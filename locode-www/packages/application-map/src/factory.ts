import {
  APPLICATION_MAP_SCHEMA_VERSION,
  type ApplicationMapFeaturePoint,
  type ApplicationMapGraph,
  type ApplicationMapMenuItem,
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
    nodes: [],
    edges: [],
    implementationResources: [],
    ignoredSourceKeys: [],
    diagnostics: [],
    unlinkedResources: [],
  };
}

export function createEmptyApplicationMapFeaturePoint(
  id: string,
  title = '新功能点',
): ApplicationMapFeaturePoint {
  return {
    id,
    title,
    descriptionMarkdown: '',
    origin: 'manual',
    syncStatus: 'planned',
  };
}

export function createEmptyApplicationMapMenuItem(
  id: string,
  title = '新菜单项',
): ApplicationMapMenuItem {
  return {
    id,
    title,
    descriptionMarkdown: '',
    origin: 'manual',
    syncStatus: 'planned',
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
