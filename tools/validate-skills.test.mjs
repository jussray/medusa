import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const validator = path.resolve('tools/validate-skills.mjs');

async function withFixture(content, run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'medusa-skill-'));
  try {
    const file = path.join(dir, 'SKILL.md');
    await writeFile(file, content, 'utf8');
    await run(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function invoke(args) {
  return spawnSync(process.execPath, [validator, ...args], { encoding: 'utf8' });
}

test('requires at least one skill path', () => {
  const result = invoke([]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /USAGE:/);
});

test('accepts complete frontmatter and no TODO markers', async () => {
  await withFixture('---\nname: sample\ndescription: A complete skill.\n---\n# Sample\n', async (file) => {
    const result = invoke([file]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /valid/);
  });
});

test('rejects missing frontmatter', async () => {
  await withFixture('# No metadata\n', async (file) => {
    const result = invoke([file]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /missing frontmatter/);
  });
});

test('rejects unterminated frontmatter', async () => {
  await withFixture('---\nname: sample\ndescription: incomplete\n', async (file) => {
    const result = invoke([file]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unterminated frontmatter/);
  });
});

test('rejects missing metadata and TODO placeholders', async () => {
  for (const content of [
    '---\nname: sample\n---\n',
    '---\nname: sample\ndescription: [TODO describe]\n---\n',
    '---\nname: sample\ndescription: complete\n---\nBody [TODO]\n',
  ]) {
    await withFixture(content, async (file) => {
      const result = invoke([file]);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /incomplete metadata|TODO remains/);
    });
  }
});
