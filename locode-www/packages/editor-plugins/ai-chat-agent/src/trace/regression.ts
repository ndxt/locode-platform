import type { AgentTraceSessionDetail } from '@shenbi/ai-contracts';

export interface AgentTraceRegressionCheck {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface AgentTraceRegressionResult {
  caseId: string;
  overallScore: number;
  checks: AgentTraceRegressionCheck[];
  summary: string;
}

export interface AgentTraceRegressionDiff {
  baselineCaseId: string;
  candidateCaseId: string;
  overallDelta: number;
  improvedChecks: string[];
  regressedChecks: string[];
}

function parsePlanTasks(detail: AgentTraceSessionDetail): Array<Record<string, unknown>> {
  const planEvent = [...detail.clientEvents]
    .reverse()
    .find((event) => event.kind === 'plan_parsed' && Array.isArray(event.payload?.['tasks']));
  if (!planEvent?.payload) {
    return [];
  }
  return planEvent.payload['tasks'] as Array<Record<string, unknown>>;
}

function hasCrudIntent(detail: AgentTraceSessionDetail): boolean {
  const text = `${detail.initialPrompt ?? ''}\n${detail.taskSummary}`;
  return /(crud|增删改查|新增|编辑|删除|查询)/i.test(text);
}

export function gradeAgentTraceSession(
  detail: AgentTraceSessionDetail,
  caseId = detail.id,
): AgentTraceRegressionResult {
  const planTasks = parsePlanTasks(detail);
  const apiTasks = planTasks.filter((task) => task['docType'] === 'api');
  const pageTasks = planTasks.filter((task) => task['docType'] === 'page');
  const checks: AgentTraceRegressionCheck[] = [
    {
      id: 'repair_budget',
      label: 'Repair budget',
      pass: detail.scorecard.summary.repairCount <= 2,
      detail: `repair=${detail.scorecard.summary.repairCount}`,
    },
    {
      id: 'latency_budget',
      label: 'Latency budget',
      pass: detail.scorecard.summary.slowestTurnMs <= 15_000,
      detail: `slowestTurn=${detail.scorecard.summary.slowestTurnMs}ms`,
    },
    {
      id: 'json_budget',
      label: 'Single JSON budget',
      pass: detail.scorecard.summary.maxOutputBytes <= 30_000,
      detail: `maxOutput=${detail.scorecard.summary.maxOutputBytes} bytes`,
    },
    {
      id: 'crud_split',
      label: 'CRUD split',
      pass: !hasCrudIntent(detail) || apiTasks.length === 0 || apiTasks.length >= 4,
      detail: `apiTasks=${apiTasks.length}`,
    },
    {
      id: 'depends_on_closure',
      label: 'Page/API closure',
      pass:
        pageTasks.length === 0
        || apiTasks.length === 0
        || pageTasks.some(
          (task) => Array.isArray(task['dependsOn']) && task['dependsOn'].length > 0,
        ),
      detail: `pageTasks=${pageTasks.length}, apiTasks=${apiTasks.length}`,
    },
    {
      id: 'template_fast_path',
      label: 'Template fast path',
      pass: !detail.scorecard.summary.templateCandidate || detail.scorecard.summary.turnCount <= 4,
      detail: `templateCandidate=${detail.scorecard.summary.templateCandidate}`,
    },
  ];

  const passCount = checks.filter((check) => check.pass).length;
  const overallScore = Math.round((passCount / checks.length) * 100);
  return {
    caseId,
    overallScore,
    checks,
    summary: `${passCount}/${checks.length} checks passed`,
  };
}

export function diffAgentTraceRegression(
  baseline: AgentTraceRegressionResult,
  candidate: AgentTraceRegressionResult,
): AgentTraceRegressionDiff {
  const baselineChecks = new Map(baseline.checks.map((check) => [check.id, check.pass]));
  const improvedChecks: string[] = [];
  const regressedChecks: string[] = [];

  for (const check of candidate.checks) {
    const previous = baselineChecks.get(check.id);
    if (previous === undefined || previous === check.pass) {
      continue;
    }
    if (check.pass) {
      improvedChecks.push(check.id);
    } else {
      regressedChecks.push(check.id);
    }
  }

  return {
    baselineCaseId: baseline.caseId,
    candidateCaseId: candidate.caseId,
    overallDelta: candidate.overallScore - baseline.overallScore,
    improvedChecks,
    regressedChecks,
  };
}
