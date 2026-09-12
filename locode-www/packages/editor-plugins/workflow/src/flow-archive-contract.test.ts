import fixture from '../../../../../locode-platform-core/src/test/resources/workspace/workflow-codec.json';
import { describe, expect, it } from 'vitest';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import type { FlowDocumentSchema } from './types';

// JVM 离线转换也读取此 fixture，防止编辑器格式变更后两端悄然分歧。
describe('offline workflow format contract', () => {
  it('keeps the canonical document and parameter wrappers in sync with the JVM fixture', () => {
    const { source } = fixture;
    const document = backendFormatToFlowDocument(
      { ...source.flowJsonDesc, ...source },
      source.flowCode,
      source.flowName,
    );
    expect(document).toEqual(fixture.document);
    expect(flowDocumentToBackendFormat(document)).toEqual(fixture.persisted);
  });

  it('keeps group entry and exit compilation in sync with the JVM fixture', () => {
    expect(flowDocumentToBackendFormat(fixture.grouped as FlowDocumentSchema)).toEqual(
      fixture.groupedPersisted,
    );
  });
});
