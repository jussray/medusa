import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateControlRoomEvidence } from './control-room-gate.mjs';

const now = 1_800_000;
const scope = { repository: 'example/worker', sha: 'a'.repeat(40), worker: 'review', environment: 'production', check: 'required-ci' };
const source = { ...scope, observedAt: now };
const baseline = {
  expected: scope,
  github: { ...source, status: 'completed', conclusion: 'success' },
  deployment: { ...source, deploymentId: 'release1', serving: true },
  witness: { ...source, deploymentId: 'release1' },
  controlRoom: { ...source, authenticated: true, readOnly: true },
};

test('matching evidence correlates but never grants action authority', () => {
  assert.deepEqual(evaluateControlRoomEvidence(baseline, now), {
    status: 'CORRELATED', reasons: [], authorizesActions: false,
  });
});

for (const [plane, patch, reason] of [
  ['github', { status: 'in_progress' }, 'EXACT_GITHUB_CHECK_UNVERIFIED'],
  ['github', { check: 'other-ci' }, 'EXACT_GITHUB_CHECK_UNVERIFIED'],
  ['github', { conclusion: 'skipped' }, 'EXACT_GITHUB_CHECK_UNVERIFIED'],
  ['github', { sha: 'b'.repeat(40) }, 'EXACT_GITHUB_CHECK_UNVERIFIED'],
  ['deployment', { serving: false }, 'SERVING_DEPLOYMENT_UNVERIFIED'],
  ['deployment', { sha: undefined }, 'DEPLOYED_COMMIT_PARITY_UNVERIFIED'],
  ['witness', { deploymentId: 'other' }, 'DEPLOYED_COMMIT_PARITY_UNVERIFIED'],
  ['witness', { environment: 'preview' }, 'DEPLOYED_COMMIT_PARITY_UNVERIFIED'],
  ['witness', { observedAt: now - 900_001 }, 'DEPLOYED_COMMIT_PARITY_UNVERIFIED'],
  ['witness', { observedAt: now + 1 }, 'DEPLOYED_COMMIT_PARITY_UNVERIFIED'],
  ['controlRoom', { authenticated: false }, 'CONTROL_ROOM_READBACK_UNVERIFIED'],
  ['controlRoom', { readOnly: false }, 'CONTROL_ROOM_READBACK_UNVERIFIED'],
  ['controlRoom', { repository: 'other/worker' }, 'CONTROL_ROOM_READBACK_UNVERIFIED'],
]) {
  test(plane + ' ' + JSON.stringify(patch) + ' holds', () => {
    const result = evaluateControlRoomEvidence({ ...baseline, [plane]: { ...baseline[plane], ...patch } }, now);
    assert.equal(result.status, 'HOLD');
    assert.ok(result.reasons.includes(reason));
    assert.equal(result.authorizesActions, false);
  });
}

test('missing evidence holds and output does not echo identifiers', () => {
  assert.equal(evaluateControlRoomEvidence(null, now).status, 'HOLD');
  const result = evaluateControlRoomEvidence({ expected: scope }, now);
  assert.equal(result.status, 'HOLD');
  assert.equal(result.reasons.length, 4);
  assert.doesNotMatch(JSON.stringify(result), /example\/worker|aaaaaaaaaa/);
});
