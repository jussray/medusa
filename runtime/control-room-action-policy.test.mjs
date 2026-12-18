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
const record = (type = 'merge', overrides = {}) => ({
  approved: true, prNumber: '7', headSha, repo: 'jussray/medusa', actionType: type, ...overrides,
});
const verifier = (value) => async () => value;

test('matching provider evidence yields READY without granting authority', async () => {
  const result = await evaluateControlRoom(base);
  assert.equal(result.status, 'READY');
  assert.equal(result.authority, 'NONE');
});

test('missing or mismatched provider evidence holds', async () => {
  const variants = [
    { ...base, connectors: { ...base.connectors, github: { ...base.connectors.github, headSha: 'b'.repeat(40) } } },
    { ...base, connectors: { ...base.connectors, cloudflare: { enabled: false } } },
    { ...base, connectors: { ...base.connectors, cloudflare: { ...base.connectors.cloudflare, deploymentHeadSha: 'b'.repeat(40) } } },
    { ...base, connectors: { ...base.connectors, controlRoom: { enabled: true, readOnly: false } } },
  ];
  for (const item of variants) assert.equal((await evaluateControlRoom(item)).status, 'HOLD');
});

test('caller-supplied approval and verified booleans are ignored', async () => {
  const item = { ...base, actions: [{ type: 'merge', approval: { ...record(), verified: true } }] };
  assert.equal((await evaluateControlRoom(item)).status, 'HOLD');
  await assert.rejects(() => assertControlRoomReady(item), /APPROVAL_REQUIRED_MERGE/);
});

test('trusted verifier must bind exact PR, repo, action, and head', async () => {
  const item = { ...base, actions: [{ type: 'merge', approval: { prNumber: '7' } }] };
  const invalid = [null, record('merge', { headSha: 'b'.repeat(40) }), record('merge', { repo: 'other/repo' }), record('deploy'), record('merge', { prNumber: '0' })];
  for (const result of invalid) {
    await assert.rejects(() => assertControlRoomReady(item, { verifyApproval: verifier(result) }), /APPROVAL_REQUIRED_MERGE/);
  }
  const passed = await assertControlRoomReady(item, { verifyApproval: verifier(record()) });
  assert.equal(passed.status, 'READY');
  assert.equal(passed.authority, 'NONE');
});

test('verifier errors fail closed', async () => {
  const item = { ...base, actions: [{ type: 'merge', approval: { prNumber: '7' } }] };
  const result = await evaluateControlRoom(item, { verifyApproval: async () => { throw Error('unavailable'); } });
  assert.equal(result.status, 'HOLD');
});

test('advisory actions remain non-authorizing', async () => {
  const result = await evaluateControlRoom({ ...base, actions: [{ type: 'assess' }] });
  assert.equal(result.status, 'READY');
  assert.equal(result.actions[0].authority, 'NONE');
});

test('unknown actions and malformed SHAs fail closed', async () => {
  assert.equal((await evaluateControlRoom({ ...base, actions: [{ type: 'execute-arbitrary' }] })).status, 'HOLD');
  assert.equal((await evaluateControlRoom({ ...base, target: { ...base.target, headSha: 'abc123' } })).status, 'HOLD');
});
