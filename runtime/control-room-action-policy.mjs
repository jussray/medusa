const CONSEQUENTIAL = new Set([
  'publish', 'spend', 'delete', 'merge', 'deploy', 'change-access',
  'write-production', 'rotate-secret', 'change-dns', 'send',
]);
const ADVISORY = new Set(['assess', 'review', 'inspect', 'test', 'report']);
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+$/;
const PR_NUMBER = /^[1-9][0-9]*$/;
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;

function exactApproval(record, action, target) {
  return record?.approved === true
    && PR_NUMBER.test(String(record.prNumber ?? ''))
    && record.headSha === target.headSha
    && record.repo === target.repo
    && record.actionType === action.type;
}

// verifyApproval is a trusted server-side adapter injected by the caller.
// Never pass a client-supplied function or treat action.approval as evidence.
// The adapter must read GitHub approval state and return its independently
// fetched binding, or null. This policy is still not an executor.
export async function evaluateControlRoom(input = {}, { verifyApproval } = {}) {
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

  const actionResults = [];
  for (const action of actions) {
    const type = typeof action?.type === 'string' ? action.type : '';
    if (ADVISORY.has(type)) {
      actionResults.push({ type, allowed: true, authority: 'NONE' });
      continue;
    }
    if (CONSEQUENTIAL.has(type)) {
      let verifiedRecord = null;
      if (validTarget && typeof verifyApproval === 'function') {
        try {
          verifiedRecord = await verifyApproval({ actionType: type, target: { repo: target.repo, headSha: target.headSha }, prNumber: action?.approval?.prNumber ?? null });
        } catch {
          verifiedRecord = null;
        }
      }
      const allowed = validTarget && exactApproval(verifiedRecord, action, target);
      if (!allowed) findings.push(`APPROVAL_REQUIRED_${type.toUpperCase()}`);
      actionResults.push({ type, allowed, authority: 'NONE' });
      continue;
    }
    findings.push('ACTION_TYPE_UNRECOGNIZED');
    actionResults.push({ type: type || null, allowed: false, authority: 'NONE' });
  }

  const uniqueFindings = [...new Set(findings)];
  return {
    status: uniqueFindings.length ? 'HOLD' : 'READY',
    authority: 'NONE',
    target: { repo: target.repo ?? null, headSha: target.headSha ?? null },
    findings: uniqueFindings,
    actions: actionResults,
  };
}

export async function assertControlRoomReady(input, options) {
  const result = await evaluateControlRoom(input, options);
  if (result.status !== 'READY') {
    throw new Error(`CONTROL_ROOM_HOLD:${result.findings.join(',')}`);
  }
  return result;
}
