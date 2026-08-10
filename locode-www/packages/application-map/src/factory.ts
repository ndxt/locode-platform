import {
  APPLICATION_MAP_SCHEMA_VERSION,
  type ApplicationMapGraph,
  type ApplicationMapNodeSpec,
  type ApplicationMapState,
} from './types';

export function createEmptyApplicationMapNodeSpec(): ApplicationMapNodeSpec {
  return {
    summaryMarkdown: '',
    implementationMarkdown: '',
    fields: [],
    acceptanceCriteria: [],
  };
}

export function createEmptyApplicationMapGraph(
  applicationId: string,
  name = '应用地图',
): ApplicationMapGraph {
  return {
    id: `${applicationId}_application_map`,
    applicationId,
    name,
    layoutDirection: 'horizontal',
    viewport: { x: 0, y: 0, zoom: 1 },
    showApiNodes: false,
    nodes: [],
    edges: [],
    ignoredSourceKeys: [],
    diagnostics: [],
    unlinkedResources: [],
  };
}

export function createEmptyApplicationMapState(
  applicationId: string,
  name?: string,
): ApplicationMapState {
  return {
    schemaVersion: APPLICATION_MAP_SCHEMA_VERSION,
    revision: 0,
    draft: createEmptyApplicationMapGraph(applicationId, name),
  };
}

export function cloneApplicationMapValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
