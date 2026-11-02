import { describe, expect, it } from 'vitest';
import {
  allocateWorkflowApprovalNodeCode,
  buildWorkflowApprovalFragment,
  parseWorkflowApprovalMode,
  switchWorkflowApprovalStructure,
  workflowApprovalEdgeDefaults,
  WORKFLOW_APPROVAL_MODES,
  type WorkflowApprovalIdFactory,
} from './workflow-approval';

function ids(): WorkflowApprovalIdFactory {
  let node = 0;
  let edge = 0;
  return { nodeId: (prefix) => `${prefix}_${node++}`, edgeId: () => `edge_${edge++}` };
}

describe('shared canonical workflow approval', () => {
  it.each(WORKFLOW_APPROVAL_MODES)(
    'constructs %s with one C exit and persistent result identity',
    (mode) => {
      const fragment = buildWorkflowApprovalFragment({
        mode,
        nodeCode: 'REVIEW',
        idFactory: ids(),
      });
      const approval = fragment.nodes.find((node) => node.id === fragment.approveNodeId)!;
      expect(approval.type).toBe('commonly');
      expect(approval.properties).toMatchObject({ nodeCode: 'REVIEW', nodeType: 'C' });
      expect(JSON.parse(String(approval.properties.optParam)).approve).toEqual({
        mode,
        reject: 'end',
      });
      expect(fragment.resultVariable).toBe('_approveResult_REVIEW');
      expect(fragment.passCondition).toBe("_approveResult_REVIEW == 'agree'");
      expect(fragment.rejectCondition).toBe('else');
      expect(fragment.edges.filter((edge) => edge.startNodeId === fragment.approveNodeId)).toEqual([
        expect.objectContaining({ endNodeId: fragment.resultNodeId }),
      ]);
      if (['S', 'O', 'W'].includes(mode)) {
        expect(fragment.nodes).toHaveLength(3);
        expect(fragment.nodes[0]).toMatchObject({
          type: 'instance',
          properties: { multiInstType: 'U' },
        });
        expect(fragment.entryNodeId).toBe(fragment.nodes[0]?.id);
        expect(fragment.edges[0]).toMatchObject({
          startNodeId: fragment.entryNodeId,
          endNodeId: fragment.approveNodeId,
        });
      } else {
        expect(fragment.nodes).toHaveLength(2);
        expect(fragment.entryNodeId).toBe(fragment.approveNodeId);
      }
    },
  );

  it('preserves full explicit PageBinding, approval options and assignment properties without guessing a parameter', () => {
    const binding = {
      mode: 'form',
      pageCode: 'review-page',
      params: { id: '=business.id' },
      approve: {
        mode: 'W',
        param: 'configuredThreshold',
        reject: 'route',
        dedup: false,
        allowBlankSubmit: true,
        opinionRequired: true,
        urge: { dailyLimit: 3 },
        maxChainLength: 8,
      },
    };
    const properties = {
      optParam: JSON.stringify(binding),
      roleType: 'BJ',
      roleCode: 'reviewers',
      stageCode: 'review-stage',
    };
    const before = structuredClone(properties);
    const fragment = buildWorkflowApprovalFragment({
      mode: 'W',
      nodeCode: 'REVIEW',
      idFactory: ids(),
      approveProperties: properties,
      expansionProperties: { roleType: 'XZ', roleCode: 'actualRank', unitExp: 'actualUnit' },
    });
    const approval = fragment.nodes.find((node) => node.id === fragment.approveNodeId)!;
    expect(JSON.parse(String(approval.properties.optParam))).toEqual(binding);
    expect(approval.properties).toMatchObject({
      roleType: 'BJ',
      roleCode: 'reviewers',
      stageCode: 'review-stage',
    });
    expect(fragment.nodes[0]?.properties).toMatchObject({
      roleType: 'XZ',
      roleCode: 'actualRank',
      unitExp: 'actualUnit',
    });
    expect(properties).toEqual(before);
    const override = buildWorkflowApprovalFragment({
      mode: 'L',
      nodeCode: 'REVIEW',
      idFactory: ids(),
      approveProperties: properties,
      param: 'explicitApprovers',
      reject: 'toPrev',
    });
    expect(JSON.parse(String(override.nodes[0]?.properties.optParam)).approve).toEqual({
      ...binding.approve,
      mode: 'L',
      param: 'explicitApprovers',
      reject: 'toPrev',
    });
  });

  it('does not silently discard a malformed explicit binding', () => {
    expect(() =>
      buildWorkflowApprovalFragment({
        mode: 'S',
        nodeCode: 'REVIEW',
        idFactory: ids(),
        approveProperties: { optParam: '{broken' },
      }),
    ).toThrow();
  });

  it('prefills conditions only with the actual nodeCode and never overwrites authored routes', () => {
    expect(workflowApprovalEdgeDefaults([], 'REVIEW')).toEqual({
      transName: '审批通过',
      transCondition: "_approveResult_REVIEW == 'agree'",
    });
    expect(workflowApprovalEdgeDefaults(["_approveResult_REVIEW == 'agree'"], 'REVIEW')).toEqual({
      transName: '审批否决',
      transCondition: 'else',
    });
    expect(workflowApprovalEdgeDefaults([])).toEqual({});
    expect(workflowApprovalEdgeDefaults(['businessCondition'], 'REVIEW')).toEqual({});
    expect(workflowApprovalEdgeDefaults(['else'], 'REVIEW')).toEqual({});
  });

  it('switches the same authored fragment between topology families without changing rule or binding', () => {
    const fragment = buildWorkflowApprovalFragment({
      mode: 'W',
      nodeCode: 'REVIEW',
      param: 'actualVotes',
      reject: 'route',
      idFactory: ids(),
      approveProperties: { stageCode: 'stage', roleCode: 'assigned' },
    });
    const original = structuredClone(fragment);
    const serial = switchWorkflowApprovalStructure({
      ...fragment,
      nextMode: 'L',
      idFactory: ids(),
    })!;
    expect(serial.nodes.map((node) => node.type)).toEqual(['commonly', 'branch']);
    const approval = serial.nodes.find((node) => node.id === fragment.approveNodeId)!;
    expect(approval.properties).toEqual(
      original.nodes.find((node) => node.id === fragment.approveNodeId)?.properties,
    );
    const parallel = switchWorkflowApprovalStructure({
      ...serial,
      approveNodeId: fragment.approveNodeId,
      nextMode: 'S',
      idFactory: { nodeId: () => 'new_expansion', edgeId: () => 'new_edge' },
    })!;
    expect(parallel.nodes.at(-1)?.properties.stageCode).toBe('stage');
    expect(parallel.edges.at(-1)).toMatchObject({
      startNodeId: 'new_expansion',
      endNodeId: fragment.approveNodeId,
    });
    expect(fragment).toEqual(original);
    expect(parseWorkflowApprovalMode(approval.properties.optParam)).toBe('W');
  });

  it('allocates a unique approval code without altering the caller set', () => {
    const existing = new Set(['APPROVE', 'APPROVE_2']);
    expect(allocateWorkflowApprovalNodeCode(existing)).toBe('APPROVE_3');
    expect([...existing]).toEqual(['APPROVE', 'APPROVE_2']);
  });
});
