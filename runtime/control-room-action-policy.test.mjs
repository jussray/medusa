import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateControlRoom, assertControlRoomReady } from './control-room-action-policy.mjs';

const headSha = 'a'.repeat(40);
const base = {
  target: { repo: 'jussray/medusa', headSha, cloudflare: true },
  connectors: {
    github: { enabled: true, readOnly: true, headSha },
    cloudflare: { enabled: true, readOnly: true, providerReadback: true, deploymentHeadSha: headSha },
    controlRoom: { enabled: true, readOnly: true },
  },
  actions: [],
};

const approval = (type = 'merge') => ({
  approved: true, verified: true, prNumber: '7', headSha,
  repo: 'jussray/medusa', actionType: type,
});

test('ready requires matching GitHub evidence, Cloudflare readback, and read-only control room', () => {
  const result = evaluateControlRoom(base);
  assert.equal(result.status, 'READY');
  assert.equal(result.authority, 'NONE');
});

test('missing or mismatched provider evidence holds', () => {
  const variants = [
    { ...base, connectors: { ...base.connectors, github: { ...base.connectors.github, headSha: 'b'.repeat(40) } } },
    { ...base, connectors: { ...base.connectors, cloudflare: { enabled: false } } },
    { ...base, connectors: { ...base.connectors, cloudflare: { ...base.connectors.cloudflare, deploymentHeadSha: 'b'.repeat(40) } } },
    { ...base, connectors: { ...base.connectors, controlRoom: { enabled: true, readOnly: false } } },
  ];
  for (const variant of variants) assert.equal(evaluateControlRoom(variant).status, 'HOLD');
});

test('consequential actions require independently verified exact PR, repo, action, and head approval', () => {
  const invalid = [
    { approved: true, verified: true, prNumber: '7', headSha: 'b'.repeat(40), repo: 'jussray/medusa', actionType: 'merge' },
    { ...approval(), verified: false },
    { ...approval(), repo: 'other/repo' },
    { ...approval(), actionType: 'deploy' },
    { ...approval(), prNumber: '0' },
  ];
  for (const item of invalid) {
    const pending = { ...base, actions: [{ type: 'merge', approval: item }] };
    assert.throws(() => assertControlRoomReady(pending), /APPROVAL_REQUIRED_MERGE/);
  }
  const approved = { ...base, actions: [{ type: 'merge', approval: approval() }] };
  const result = assertControlRoomReady(approved);
  assert.equal(result.status, 'READY');
  assert.equal(result.authority, 'NONE');
  assert.equal(result.actions[0].allowed, true);
});

test('advisory actions remain non-authorizing', () => {
  const result = evaluateControlRoom({ ...base, actions: [{ type: 'assess' }] });
  assert.equal(result.status, 'READY');
  assert.equal(result.authority, 'NONE');
  assert.equal(result.actions[0].allowed, true);
  assert.equal(result.actions[0].authority, 'NONE');
});

test('unknown action types fail closed', () => {
  const result = evaluateControlRoom({ ...base, actions: [{ type: 'execute-arbitrary' }] });
  assert.equal(result.status, 'HOLD');
  assert.ok(result.findings.includes('ACTION_TYPE_UNRECOGNIZED'));
  assert.equal(result.actions[0].allowed, false);
});

test('malformed target SHA cannot produce READY', () => {
  const result = evaluateControlRoom({ ...base, target: { ...base.target, headSha: 'abc123' } });
  assert.equal(result.status, 'HOLD');
});
