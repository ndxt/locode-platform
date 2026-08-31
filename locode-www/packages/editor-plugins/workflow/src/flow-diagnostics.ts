import type {
  DiagnosticProviderContext,
  DiagnosticProviderContribution,
  EditorDiagnostic,
  EditorDiagnosticAnchor,
} from '@shenbi/editor-plugin-api';
import type { FlowNodeType } from './types';
import { isFlowDocumentSchema } from './flow-document';
import {
  validateFlowDocumentNode,
  validateFlowEdgeProperties,
  validateFlowDocumentAttrs,
  validateEdgeDeadlineProperties,
} from './flow-validation';
import { collectFlowBranchRouteIssues } from './flow-branch-routes';
import { collectFlowGroupRouteIssues } from './flow-groups';
import { collectApproveExitCodeIssues } from './flow-approve-macro';

const FLOW_DIAGNOSTIC_PROVIDER_ID = 'shenbi.flow.validation';

function buildChain(context: DiagnosticProviderContext) {
  return {
    reference: context.file.id,
    scope: 'flow',
    page: context.file.name ?? context.file.id,
  };
}

function createNodeAnchor(
  fileId: string,
  nodeId: string,
  fieldKey?: string,
): EditorDiagnosticAnchor {
  return {
    fileId,
    nodeId,
    ...(fieldKey ? { fieldKey } : {}),
  };
}

function createDiagnostic(
  context: DiagnosticProviderContext,
  code: string,
  message: string,
  anchors?: EditorDiagnosticAnchor | undefined,
): EditorDiagnostic {
  return {
    id: [context.file.id, code, anchors?.nodeId ?? anchors?.fieldKey ?? 'file', message].join(':'),
    level: 'error',
    code,
    message,
    file: context.file,
    ...(anchors ? { anchors } : {}),
    chain: buildChain(context),
  };
}

export async function collectFlowDiagnostics(
  context: DiagnosticProviderContext,
): Promise<EditorDiagnostic[]> {
  if (context.file.type !== 'flow' || !isFlowDocumentSchema(context.content)) {
    return [];
  }

  const diagnostics: EditorDiagnostic[] = [];

  const attrsIssues = validateFlowDocumentAttrs(context.content.attrs ?? {});
  for (const issue of attrsIssues) {
    diagnostics.push(
      createDiagnostic(context, `FLOW_REQUIRED_${issue.field.toUpperCase()}`, issue.message, {
        fileId: context.file.id,
      }),
    );
  }

  for (const node of context.content.nodes) {
    const issues = validateFlowDocumentNode(node);
    for (const issue of issues) {
      diagnostics.push(
        createDiagnostic(
          context,
          `FLOW_REQUIRED_${issue.field.toUpperCase()}`,
          issue.message,
          createNodeAnchor(context.file.id, node.id, issue.field),
        ),
      );
    }
  }

  for (const issue of collectFlowBranchRouteIssues(context.content)) {
    diagnostics.push(
      createDiagnostic(
        context,
        `FLOW_REQUIRED_${issue.field.toUpperCase()}`,
        issue.message,
        createNodeAnchor(context.file.id, issue.branchNodeId, issue.field),
      ),
    );
  }

  for (const issue of collectFlowGroupRouteIssues(context.content)) {
    diagnostics.push(
      createDiagnostic(
        context,
        `FLOW_REQUIRED_${issue.field.toUpperCase()}`,
        issue.message,
        createNodeAnchor(context.file.id, issue.groupId, issue.field),
      ),
    );
  }

  // 审批环节代码引用漂移（复审整改，E-4 配套）：出线条件引用的
  // _approveResult_<X> 与该环节当前 nodeCode 不一致
  for (const issue of collectApproveExitCodeIssues(context.content)) {
    diagnostics.push(
      createDiagnostic(
        context,
        'FLOW_APPROVE_EXIT_CODE_MISMATCH',
        issue.message,
        createNodeAnchor(context.file.id, issue.approveNodeId, 'transCondition'),
      ),
    );
  }

  const nodeById = new Map(context.content.nodes.map((n) => [n.id, n]));
  for (const edge of context.content.edges) {
    const sourceNode = nodeById.get(edge.startNodeId);
    const sourceNodeType = sourceNode?.type as FlowNodeType | undefined;
    const baseIssues = validateFlowEdgeProperties(sourceNodeType, edge.properties);
    const deadlineIssues = validateEdgeDeadlineProperties(edge.properties);
    for (const issue of [...baseIssues, ...deadlineIssues]) {
      diagnostics.push(
        createDiagnostic(context, `FLOW_REQUIRED_${issue.field.toUpperCase()}`, issue.message, {
          fileId: context.file.id,
        }),
      );
    }
  }

  return diagnostics.sort((left, right) => left.id.localeCompare(right.id));
}

export const flowDiagnosticProvider: DiagnosticProviderContribution = {
  id: FLOW_DIAGNOSTIC_PROVIDER_ID,
  order: 20,
  fileTypes: ['flow'],
  provide: async (context) => collectFlowDiagnostics(context),
};
