import type { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';

let activeService: LocodeArtifactService | undefined;
let activeRunInterrupt: ((reason: string) => void) | undefined;
let activeRunResume:
  | ((
      session: NonNullable<
        Awaited<ReturnType<LocodeArtifactService['getApplicationMapPlan']>>['session']
      >,
    ) => void | Promise<void>)
  | undefined;

export function setActiveApplicationMapPlanService(service: LocodeArtifactService | undefined) {
  activeService = service;
}

export function setActiveApplicationMapPlanRunInterrupt(
  interrupt: ((reason: string) => void) | undefined,
) {
  activeRunInterrupt = interrupt;
}

export function setActiveApplicationMapPlanRunResume(
  resume:
    | ((
        session: NonNullable<
          Awaited<ReturnType<LocodeArtifactService['getApplicationMapPlan']>>['session']
        >,
      ) => void | Promise<void>)
    | undefined,
) {
  activeRunResume = resume;
}

export async function controlActiveApplicationMapPlan(action: 'pause' | 'resume' | 'discard') {
  const current = await activeService?.getApplicationMapPlan();
  const session = current?.session;
  if (
    !activeService ||
    !session ||
    session.status === 'discarded' ||
    (session.status === 'staged' && action !== 'discard')
  ) {
    return { accepted: false, reason: 'no-active-plan' };
  }
  const result = await activeService.controlApplicationMapPlan({
    planId: session.planId,
    action,
  });
  if (action === 'pause') activeRunInterrupt?.('Application map planning paused.');
  if (action === 'resume' && result.session) await activeRunResume?.(result.session);
  return { accepted: true, session: result.session };
}

export async function settleActiveApplicationMapPlanRun(input: {
  error?: string;
  manualPause?: boolean;
}) {
  if (!activeService || input.manualPause) return { accepted: false, reason: 'manual-pause' };
  const current = await activeService.getApplicationMapPlan();
  const session = current.session;
  if (!session || session.status !== 'active') {
    return { accepted: false, reason: 'no-running-plan' };
  }
  const incomplete = session.nodeOrder.filter(
    (nodeId) => session.nodeStates[nodeId]?.status !== 'completed',
  );
  if (incomplete.length === 0) {
    const staged = await activeService.stageApplicationMapPlan({ planId: session.planId });
    return { accepted: true, session: staged.session, stage: staged.stage };
  }
  const failed = await activeService.failApplicationMapPlanActiveNode({
    planId: session.planId,
    error: input.error?.trim() || '模型运行已结束，但当前页面尚未生成完成。',
  });
  return { accepted: true, session: failed.session };
}

export async function commitActiveApplicationMapPlan(stageId?: string) {
  const current = await activeService?.getApplicationMapPlan();
  const session = current?.session;
  if (!activeService || !session || session.status !== 'staged' || !session.stageId) {
    return { accepted: false, reason: 'no-staged-plan' };
  }
  if (stageId && stageId !== session.stageId) {
    return { accepted: false, reason: 'stage-mismatch' };
  }
  const result = await activeService.commitApplicationMapStage(session.stageId);
  if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
    globalThis.dispatchEvent(
      new CustomEvent('application-map-updated', {
        detail: { applicationId: session.applicationId, revision: result.state.revision },
      }),
    );
  }
  return { accepted: true, result };
}

export async function prepareActiveApplicationMapPlanCommit() {
  const current = await activeService?.getApplicationMapPlan();
  const session = current?.session;
  if (!activeService || !session || session.status !== 'staged') {
    return { accepted: false, reason: 'no-staged-plan' };
  }
  if (session.stageId) return { accepted: true, session };
  const result = await activeService.stageApplicationMapPlan({ planId: session.planId });
  return {
    accepted: Boolean(result.stage?.ok && result.session?.stageId),
    session: result.session,
    stage: result.stage,
  };
}
