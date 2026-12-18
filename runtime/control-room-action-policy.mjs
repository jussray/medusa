const CONSEQUENTIAL = new Set([
  'publish', 'spend', 'delete', 'merge', 'deploy', 'change-access',
  'write-production', 'rotate-secret', 'change-dns', 'send',
]);
const ADVISORY = new Set(['assess', 'review', 'inspect', 'test', 'report']);
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PR_NUMBER = /^[1-9][0-9]*$/;
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;

// This is a policy evaluator, not an authenticator or executor.
// approval.verified must come from a trusted server-side GitHub readback,
// never from client input or prose. A READY result still grants no authority.
function approvalMatches(action, target) {
  const approval = action?.approval;
  return approval?.approved === true
    && approval?.verified === true
    && nonempty(approval.prNumber)
    && PR_NUMBER.test(approval.prNumber)
    && approval.headSha === target.headSha
    && approval.repo === target.repo
    && approval.actionType === action.type;
}

export function evaluateControlRoom(input = {}) {
  const target = input.target ?? {};
  const connectors = input.connectors ?? {};
  const actions = Array.isArray(input.actions) ? input.actions : [];
  const findings = [];
  const validTarget = nonempty(target.repo) && REPO.test(target.repo)
    && nonempty(target.headSha) && SHA.test(target.headSha);

  if (!validTarget) findings.push('TARGET_HEAD_REQUIRED');

  const github = connectors.github;
  if (!github?.enabled || !github?.readOnly || github?.headSha !== target.headSha || !validTarget) {
    findings.push('CONNECTOR_GITHUB_EVIDENCE_REQUIRED');
  }

  if (target.cloudflare === true) {
    const cloudflare = connectors.cloudflare;
    if (!cloudflare?.enabled || !cloudflare?.readOnly || cloudflare?.providerReadback !== true) {
      findings.push('CONNECTOR_CLOUDFLARE_READBACK_REQUIRED');
    }
    if (cloudflare?.deploymentHeadSha !== target.headSha || !validTarget) {
      findings.push('CONNECTOR_CLOUDFLARE_COMMIT_PARITY_REQUIRED');
    }
  }

  const controlRoom = connectors.controlRoom;
  if (!controlRoom?.enabled || !controlRoom?.readOnly) {
    findings.push('CONTROL_ROOM_READ_ONLY_REQUIRED');
  }

  const actionResults = actions.map((action) => {
    const type = typeof action?.type === 'string' ? action.type : '';
    if (ADVISORY.has(type)) return { type, allowed: true, authority: 'NONE' };
    if (CONSEQUENTIAL.has(type)) {
      const allowed = validTarget && approvalMatches(action, target);
      if (!allowed) findings.push(`APPROVAL_REQUIRED_${type.toUpperCase()}`);
      return { type, allowed, authority: 'NONE' };
    }
    findings.push('ACTION_TYPE_UNRECOGNIZED');
    return { type: type || null, allowed: false, authority: 'NONE' };
  });

  const uniqueFindings = [...new Set(findings)];
  return {
    status: uniqueFindings.length ? 'HOLD' : 'READY',
    authority: 'NONE',
    target: { repo: target.repo ?? null, headSha: target.headSha ?? null },
    findings: uniqueFindings,
    actions: actionResults,
  };
}

export function assertControlRoomReady(input) {
  const result = evaluateControlRoom(input);
  if (result.status !== 'READY') {
    throw new Error(`CONTROL_ROOM_HOLD:${result.findings.join(',')}`);
  }
  return result;
}
