import fixture from '../../../../../locode-platform-core/src/test/resources/workspace/workflow-codec.json';
import { describe, expect, it } from 'vitest';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import type { FlowDocumentSchema } from './types';

// 此 fixture 校验编辑器与后端保存格式；项目 Git/ZIP 归档直接保留数据库原生 JSON。
describe('workflow editor and backend format contract', () => {
  it('keeps the canonical document and parameter wrappers in sync with the shared fixture', () => {
    const { source } = fixture;
    const document = backendFormatToFlowDocument(
      { ...source.flowJsonDesc, ...source },
      source.flowCode,
      source.flowName,
    );
    expect(document).toEqual(fixture.document);
    expect(flowDocumentToBackendFormat(document)).toEqual(fixture.persisted);
  });

  it('keeps group entry and exit compilation in sync with the shared fixture', () => {
    expect(flowDocumentToBackendFormat(fixture.grouped as FlowDocumentSchema)).toEqual(
      fixture.groupedPersisted,
    );
  });
});
