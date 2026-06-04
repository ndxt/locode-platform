import type {
  DiagnosticProviderContext,
  DiagnosticProviderContribution,
  EditorDiagnostic,
} from '@shenbi/editor-plugin-api';

/**
 * Phase 2 extension point:
 * host may register a TypeScript-powered semantic diagnostic engine
 * (for example, worker-based deep checks on blur/manual trigger).
 */
export interface SemanticDiagnosticEngine {
  provide: (context: DiagnosticProviderContext) => EditorDiagnostic[] | Promise<EditorDiagnostic[]>;
}

let semanticEngine: SemanticDiagnosticEngine | undefined;

export function registerSemanticDiagnosticEngine(
  engine: SemanticDiagnosticEngine | undefined,
): void {
  semanticEngine = engine;
}

export const SEMANTIC_DIAGNOSTIC_PROVIDER_ID = 'shenbi.diagnostics.semantic-ts';

export const semanticDiagnosticProvider: DiagnosticProviderContribution = {
  id: SEMANTIC_DIAGNOSTIC_PROVIDER_ID,
  order: 50,
  fileTypes: ['page', 'mobile'],
  provide: async (context) => {
    if (!semanticEngine) {
      return [];
    }
    const diagnostics = await semanticEngine.provide(context);
    return Array.isArray(diagnostics) ? diagnostics : [];
  },
};
