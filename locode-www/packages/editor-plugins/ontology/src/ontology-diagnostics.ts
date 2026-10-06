import { ontologyText } from './i18n';
import type { DiagnosticProviderContribution } from '@shenbi/editor-plugin-api';
import { record } from './model-graph';
import { unifiedGraph } from './unified-graph';

/** Project the canvas's model issues into the host's current-file Problems panel. */
export const ontologyGraphDiagnosticProvider: DiagnosticProviderContribution = {
  id: 'shenbi.diagnostics.ontology-graph',
  order: 20,
  fileTypes: ['ontology'],
  provide: ({ file, content }) => {
    if (!record(content)) return [];
    return unifiedGraph(content).issues.map((message, index) => ({
      id: `${file.id}:ontology-graph:${index}`,
      level: 'error',
      code: 'ONTOLOGY_MODEL_GRAPH_ISSUE',
      message,
      file,
      chain: {
        get reference() {
          return ontologyText(
            'ontologydiagnostics.ontologyGraphDiagnosticProvider.provide.chain.reference.modelStructure',
          );
        },
        get scope() {
          return ontologyText(
            'ontologydiagnostics.ontologyGraphDiagnosticProvider.provide.chain.scope.ontology',
          );
        },
        page: file.name ?? file.id,
      },
    }));
  },
};
