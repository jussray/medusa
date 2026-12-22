"""Offline C/D evidence integrity; never creates authority or acts on a target."""
import argparse
import hashlib
import json
import os
import re
import stat
from pathlib import Path
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

SCOPE = 'medusa-cd-offline-v1'
GENESIS = 'medusa-cd-genesis-v1'
MAX_BYTES = 16 * 1024 * 1024

def canonical(value):
    return b'medusa.cd.evidence.v1\0' + json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True, allow_nan=False).encode('ascii')

def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()

def hexval(value, length):
    return type(value) is str and re.fullmatch('[0-9a-f]{%d}' % length, value) is not None

def shape(obj, fields):
    return type(obj) is dict and set(obj) == set(fields.split())

def valid_paths(files):
    return (type(files) is dict and 1 <= len(files) <= 64 and
            all(type(name) is str and len(name) <= 240 and
                not name.startswith('/') and '\\' not in name and
                all(part not in ('', '.', '..') and re.fullmatch(r'[A-Za-z0-9._-]+', part)
                    for part in name.split('/')) and hexval(value, 64)
                for name, value in files.items()))

def file_digest(root, name):
    # Walk with dirfds and nofollow; do not follow links on the evidence path.
    if not hasattr(os, 'O_NOFOLLOW') or not hasattr(os, 'O_DIRECTORY'):
        raise ValueError('unsupported secure path read')
    descriptors = []
    try:
        fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        descriptors.append(fd)
        parts = name.split('/')
        for part in parts[:-1]:
            fd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            descriptors.append(fd)
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        descriptors.append(fd)
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size > MAX_BYTES:
            raise ValueError('not bounded regular file')
        hasher = hashlib.sha256()
        total = 0
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_BYTES:
                raise ValueError('oversized file')
            hasher.update(chunk)
        after = os.fstat(fd)
        if (before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns):
            raise ValueError('file changed during read')
        return hasher.hexdigest()
    finally:
        for fd in reversed(descriptors):
            os.close(fd)

def verify(records, anchor, public_key, root, *, only=None):
    result = {'status': 'BLOCKED', 'authority': 'NONE', 'effect_executed': False,
              'releasable': False, 'reason': 'INVALID_INPUT'}
    try:
        if only not in (None, 'signatures', 'chain', 'drift'):
            return result
        if not (shape(anchor, 'scope head count tip files') and anchor['scope'] == SCOPE and
                hexval(anchor['head'], 40) and type(anchor['count']) is int and 2 <= anchor['count'] <= 1000 and
                hexval(anchor['tip'], 64) and valid_paths(anchor['files']) and
                isinstance(public_key, Ed25519PublicKey) and type(records) is list and len(records) == anchor['count']):
            return result
        previous = GENESIS
        passes = set()
        for sequence, signed in enumerate(records, 1):
            if not (shape(signed, 'record signature') and hexval(signed['signature'], 128)):
                return result
            item = signed['record']
            if not (shape(item, 'scope head sequence pass previous files') and
                    item['scope'] == anchor['scope'] and item['head'] == anchor['head'] and
                    type(item['sequence']) is int and item['sequence'] == sequence and
                    item['previous'] == previous and item['files'] == anchor['files'] and
                    item['pass'] in ('C', 'D') and not (item['pass'] == 'D' and 'C' not in passes) and
                    not (item['pass'] == 'C' and 'D' in passes)):
                result['reason'] = 'CHAIN_OR_SCOPE_MISMATCH'
                return result
            public_key.verify(bytes.fromhex(signed['signature']), canonical(item))
            passes.add(item['pass'])
            previous = digest(signed)
        if passes != {'C', 'D'} or previous != anchor['tip']:
            result['reason'] = 'CHECKPOINT_OR_PASS_MISMATCH'
            return result
        if any(file_digest(root, name) != expected for name, expected in anchor['files'].items()):
            result['reason'] = 'DRIFT'
            return result
    except (InvalidSignature, ValueError, TypeError, OSError, UnicodeError, OverflowError):
        result['reason'] = 'VERIFICATION_FAILED'
        return result
    result['status'] = 'DIAGNOSTIC_ONLY' if only else 'VERIFIED_NON_AUTHORIZING'
    result['reason'] = 'NO_AUTHORITY_GRANTED'
    return result

def read_bounded(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise ValueError('not regular input')
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError('oversized input')
    return data

def read_json(path):
    def unique(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('duplicate key')
            result[key] = value
        return result
    data = read_bounded(path, MAX_BYTES)
    return json.loads(data, object_pairs_hook=unique, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('constant')))

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True)
    parser.add_argument('--bundle', required=True)
    parser.add_argument('--anchor', required=True)
    parser.add_argument('--trusted-key', required=True)
    parser.add_argument('--only', choices=('signatures','chain','drift'))
    args = parser.parse_args(argv)
    try:
        paths = [Path(p).resolve(strict=True) for p in (args.bundle,args.anchor,args.trusted_key)]
        if len(set(paths)) != 3:
            raise ValueError('separate trust inputs required')
        key = serialization.load_pem_public_key(read_bounded(paths[2], 4096))
        result = verify(read_json(paths[0]), read_json(paths[1]), key, args.root, only=args.only)
    except (OSError, ValueError, TypeError, UnicodeError, RecursionError):
        result = {'status':'BLOCKED','authority':'NONE','effect_executed':False,'releasable':False,'reason':'INVALID_INPUT'}
    print(json.dumps(result, sort_keys=True))
    return 0 if result['status'] == 'VERIFIED_NON_AUTHORIZING' else 1

if __name__ == '__main__':
    raise SystemExit(main())
