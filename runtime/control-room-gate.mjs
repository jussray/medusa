// Read-only correlation of normalized observations from trusted server adapters.
// Not an authenticator: never call with client JSON or evidence extracted from prose.
const sha = /^[0-9a-f]{40}$/;
const id = /^[a-zA-Z0-9_-]{1,120}$/;
const maxAgeMs = 15 * 60 * 1000;

export function evaluateControlRoomEvidence(input, now = Date.now()) {
  const { expected, github, deployment, witness, controlRoom } = input ?? {};
  const reasons = [];
  const validTarget = typeof expected?.sha === 'string' && sha.test(expected.sha)
    && expected.sha !== '0'.repeat(40)
    && typeof expected.repository === 'string' && /^[\w.-]+\/[\w.-]+$/.test(expected.repository)
    && typeof expected.worker === 'string' && id.test(expected.worker)
    && ['preview', 'production'].includes(expected.environment)
    && typeof expected.check === 'string' && expected.check.trim().length > 0;
  const fresh = (value) => Number.isSafeInteger(now) && Number.isSafeInteger(value?.observedAt)
    && value.observedAt <= now && now - value.observedAt <= maxAgeMs;
  const sameSource = (value) => validTarget && fresh(value)
    && value.repository === expected.repository && value.sha === expected.sha;
  const sameTarget = (value) => validTarget && fresh(value)
    && value.worker === expected.worker && value.environment === expected.environment;
  if (!validTarget) reasons.push('INVALID_TARGET');
  if (!sameSource(github) || github.check !== expected.check || github.status !== 'completed' || github.conclusion !== 'success') {
    reasons.push('EXACT_GITHUB_CHECK_UNVERIFIED');
  }
  if (!sameTarget(deployment) || typeof deployment.deploymentId !== 'string'
    || !id.test(deployment.deploymentId) || deployment.serving !== true) {
    reasons.push('SERVING_DEPLOYMENT_UNVERIFIED');
  }
  if (!sameSource(witness) || !sameTarget(witness) || typeof witness.deploymentId !== 'string'
    || witness.deploymentId !== deployment?.deploymentId || deployment?.sha !== expected?.sha) {
    reasons.push('DEPLOYED_COMMIT_PARITY_UNVERIFIED');
  }
  if (!sameSource(controlRoom) || !sameTarget(controlRoom) || controlRoom.authenticated !== true
    || controlRoom.readOnly !== true) {
    reasons.push('CONTROL_ROOM_READBACK_UNVERIFIED');
  }
  return { status: reasons.length ? 'HOLD' : 'CORRELATED', reasons, authorizesActions: false };
}
