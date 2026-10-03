import fixture from '../../../../../locode-platform-core/src/test/resources/workspace/workflow-codec.json';
import { describe, expect, it } from 'vitest';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import type { FlowDocumentSchema } from './types';

// 此 fixture 校验编辑器与后端保存格式；项目 Git/ZIP 归档直接保留数据库原生 JSON。
// The original native business fixture remains authoritative. The new projection adds only
// declared aliases/presentation, and no longer invents absent collections on a native read.
const collectionKeys = ['groups', 'stages', 'variables', 'roles', 'organizes'] as const;
function expectedDocument(input: FlowDocumentSchema): FlowDocumentSchema {
  return {
    ...input,
    attrs: { ...input.attrs, flowCode: input.id },
    nodes: input.nodes.map((node) => ({
      ...node,
      properties: {
        ...node.properties,
        type: node.type,
        ...(node.properties.nodeType === 'R' ? { optType: node.properties.routerType } : {}),
      },
    })),
  };
}
function expectedPersisted(
  formal: { nodeList: Array<Record<string, unknown>>; transList: Array<Record<string, unknown>> },
  authored: FlowDocumentSchema,
) {
  const nodes = new Map(authored.nodes.map((node) => [node.id, node]));
  const edges = new Map(authored.edges.map((edge) => [edge.id, edge]));
  return {
    ...formal,
    attrs: authored.attrs,
    ...Object.fromEntries(
      collectionKeys
        .filter((key) => Object.hasOwn(authored, key))
        .map((key) => [key, authored[key]]),
    ),
    nodeList: formal.nodeList.map((node) => {
      const props = nodes.get(String(node.nodeId))!.properties;
      return {
        ...node,
        editorLabel: props.label,
        ...(Object.hasOwn(props, 'optParam') ? { editorOptParam: props.optParam } : {}),
      };
    }),
    transList: formal.transList.map((edge) => {
      const authoredEdge = edges.get(String(edge.transId))!;
      return {
        ...edge,
        editorTransId: edge.transId,
        ...Object.fromEntries(
          ['sourceHandle', 'targetHandle']
            .filter((key) => Object.hasOwn(authoredEdge, key))
            .map((key) => [key, authoredEdge[key as keyof typeof authoredEdge]]),
        ),
      };
    }),
  };
}
describe('workflow editor and backend format contract', () => {
  it('keeps the canonical document and parameter wrappers in sync with the shared fixture', () => {
    const { source } = fixture;
    const document = backendFormatToFlowDocument(
      { ...source.flowJsonDesc, ...source },
      source.flowCode,
      source.flowName,
    );
    const declared = { ...fixture.document } as unknown as FlowDocumentSchema;
    for (const key of collectionKeys)
      if (!Object.hasOwn(source.flowJsonDesc, key)) delete declared[key];
    const expected = expectedDocument(declared);
    expect(document).toEqual(expected);
    expect(flowDocumentToBackendFormat(document)).toEqual(
      expectedPersisted(fixture.persisted, expected),
    );
  });

  it('keeps group entry and exit compilation in sync with the shared fixture', () => {
    expect(flowDocumentToBackendFormat(fixture.grouped as FlowDocumentSchema)).toEqual(
      expectedPersisted(
        fixture.groupedPersisted,
        expectedDocument(fixture.grouped as FlowDocumentSchema),
      ),
    );
  });
});
