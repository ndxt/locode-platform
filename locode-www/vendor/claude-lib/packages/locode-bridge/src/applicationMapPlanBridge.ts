import type { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';

let activeService: LocodeArtifactService | undefined;

export function setActiveApplicationMapPlanService(service: LocodeArtifactService | undefined) {
  activeService = service;
}

export async function controlActiveApplicationMapPlan(action: 'pause' | 'resume' | 'discard') {
  const current = await activeService?.getApplicationMapPlan();
  const session = current?.session;
  if (!activeService || !session || ['discarded', 'staged'].includes(session.status)) {
    return { accepted: false, reason: 'no-active-plan' };
  }
  const result = await activeService.controlApplicationMapPlan({
    planId: session.planId,
    action,
  });
  return { accepted: true, session: result.session };
}
