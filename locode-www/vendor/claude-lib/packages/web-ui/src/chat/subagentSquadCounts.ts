import type { AgentSubagentRunState, AgentSubagentRunView } from './chatPanelTypes.js';

const ACTIVE_STATES = new Set<AgentSubagentRunState>([
  'queued',
  'waiting_rate_limit',
  'waiting_writer',
  'starting',
  'running',
  'waiting_permission',
  'canceling',
]);

export function isSubagentRunActive(state: AgentSubagentRunState): boolean {
  return ACTIVE_STATES.has(state);
}

export function getSubagentSquadCounts(runs: readonly Pick<AgentSubagentRunView, 'state'>[]): {
  active: number;
  total: number;
  failed: number;
  completed: number;
} {
  return runs.reduce(
    (counts, run) => {
      counts.total += 1;
      if (isSubagentRunActive(run.state)) counts.active += 1;
      if (run.state === 'completed') counts.completed += 1;
      if (run.state === 'failed' || run.state === 'conflicted') counts.failed += 1;
      return counts;
    },
    { active: 0, total: 0, failed: 0, completed: 0 },
  );
}
