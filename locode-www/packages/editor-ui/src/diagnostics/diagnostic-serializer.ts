import type { EditorDiagnostic } from '@shenbi/editor-plugin-api';
import type { ContextValueSchema } from '@shenbi/schema';

export interface SerializedEditorDiagnostic {
  id: string;
  level: EditorDiagnostic['level'];
  code: string;
  message: string;
  fileId: string;
  fileType: string;
  sourceFileId?: string | undefined;
  sourcePath?: string | undefined;
  schemaPath?: string | undefined;
  anchor?: EditorDiagnostic['anchors'] | undefined;
  expected?: ContextValueSchema | undefined;
  actual?: ContextValueSchema | undefined;
}

export function serializeDiagnosticsForAI(
  diagnostics: readonly EditorDiagnostic[],
): SerializedEditorDiagnostic[] {
  return diagnostics.map((diagnostic) => ({
    id: diagnostic.id,
    level: diagnostic.level,
    code: diagnostic.code,
    message: diagnostic.message,
    fileId: diagnostic.file.id,
    fileType: diagnostic.file.type,
    ...(diagnostic.typeContext?.sourceFileId
      ? { sourceFileId: diagnostic.typeContext.sourceFileId }
      : {}),
    ...(diagnostic.typeContext?.sourcePath ? { sourcePath: diagnostic.typeContext.sourcePath } : {}),
    ...(diagnostic.schemaPath ? { schemaPath: diagnostic.schemaPath } : {}),
    ...(diagnostic.anchors ? { anchor: diagnostic.anchors } : {}),
    ...(diagnostic.typeContext?.expected ? { expected: diagnostic.typeContext.expected } : {}),
    ...(diagnostic.typeContext?.actual ? { actual: diagnostic.typeContext.actual } : {}),
  }));
}
