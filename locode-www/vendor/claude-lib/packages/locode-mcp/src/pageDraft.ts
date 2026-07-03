import type { PageSchema, PageSurface } from '@shenbi/schema';
import { firstString, isRecord, parseOptionalJsonObject } from './utils.js';

export interface PageDraftSplitPayload {
  pageDefinition: Record<string, unknown>;
  dataStructure: Record<string, unknown>;
}

export function normalizeLocodePageSchema(schema: PageSchema): PageSchema {
  return normalizeValue(schema) as PageSchema;
}

export function normalizeLocodePageDefinition<T extends Record<string, unknown>>(definition: T): T {
  return normalizeValue(definition) as T;
}

export function splitPageSchemaForDraft(schema: PageSchema): PageDraftSplitPayload {
  const normalizedSchema = normalizeLocodePageSchema(schema);
  const { state, params, methods, lifecycle, tests } = normalizedSchema;
  const pageDefinition = { ...normalizedSchema } as Record<string, unknown>;
  delete pageDefinition.id;
  delete pageDefinition.name;
  delete pageDefinition.state;
  delete pageDefinition.params;
  delete pageDefinition.methods;
  delete pageDefinition.lifecycle;
  delete pageDefinition.tests;

  return {
    pageDefinition,
    dataStructure: {
      ...(state !== undefined ? { state } : {}),
      ...(params !== undefined ? { params } : {}),
      ...(methods !== undefined ? { methods } : {}),
      ...(lifecycle !== undefined ? { lifecycle } : {}),
      ...(tests !== undefined ? { tests } : {}),
    },
  };
}

export function mergeLocodePageDraftToSchema(draft: Record<string, unknown>): PageSchema {
  const pageId = firstString(draft, ['pageId']);
  const pageName = firstString(draft, ['pageName']);
  const fallback: PageSchema = {
    ...(pageId ? { id: pageId } : {}),
    ...(pageName ? { name: pageName } : {}),
    body: {
      id: 'root',
      component: 'Container',
      props: { style: { minHeight: '100%' } },
      children: [],
    },
  };
  const rawPageDefinition =
    parseOptionalJsonObject(draft.pageDefinition) ??
    parseOptionalJsonObject(draft.appPageDefinition) ??
    parseOptionalJsonObject(draft.page) ??
    (fallback as unknown as Record<string, unknown>);
  const pageDefinition = isRecord(rawPageDefinition.page)
    ? rawPageDefinition.page
    : rawPageDefinition;
  const rawDataStructure =
    parseOptionalJsonObject(draft.dataStructure) ??
    parseOptionalJsonObject(draft.structure) ??
    parseOptionalJsonObject(rawPageDefinition.structure) ??
    {};
  const dataStructure = isRecord(rawDataStructure.structure)
    ? rawDataStructure.structure
    : rawDataStructure;
  const merged: Record<string, unknown> = normalizeLocodePageDefinition({
    ...pageDefinition,
    ...dataStructure,
    ...(pageId ? { id: pageId } : {}),
    ...(pageName ? { name: pageName } : {}),
  });
  const surface = readPageSurface(draft);
  if (surface && merged.surface !== 'mobile' && merged.surface !== 'page') merged.surface = surface;
  if (!('body' in merged)) merged.body = fallback.body;
  return merged as unknown as PageSchema;
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => normalizeValue(item));
  if (!isRecord(value)) return value;

  const normalized: Record<string, unknown> = {};
  for (const [key, childValue] of Object.entries(value)) {
    if (key === '_component') continue;
    normalized[key] = normalizeValue(childValue);
  }
  if (
    typeof value._component === 'string' &&
    value._component.trim() &&
    typeof normalized.component !== 'string'
  ) {
    normalized.component = value._component.trim();
  }
  return normalized;
}

function readPageSurface(record: Record<string, unknown>): PageSurface | undefined {
  const value = firstString(record, ['surface', 'fileType', 'pageType', 'type']);
  if (value === 'mobile') return 'mobile';
  if (value === 'page') return 'page';
  return undefined;
}
