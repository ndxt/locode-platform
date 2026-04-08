import type { PageSchema } from '@shenbi/schema';

export interface PageDraftSplitPayload {
  pageDefinition: Record<string, unknown>;
  dataStructure: Record<string, unknown>;
}

export function splitPageSchemaForDraft(schema: PageSchema): PageDraftSplitPayload {
  const {
    id: _id,
    name: _name,
    state,
    params,
    methods,
    lifecycle,
    ...pageDefinition
  } = schema;

  return {
    pageDefinition,
    dataStructure: {
      ...(state !== undefined ? { state } : {}),
      ...(params !== undefined ? { params } : {}),
      ...(methods !== undefined ? { methods } : {}),
      ...(lifecycle !== undefined ? { lifecycle } : {}),
    },
  };
}
