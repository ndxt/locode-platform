import type { PageSchema } from '@shenbi/schema';
import { normalizeLocodePageSchema } from './page-schema-normalize';

export interface PageDraftSplitPayload {
  pageDefinition: Record<string, unknown>;
  dataStructure: Record<string, unknown>;
}

export function splitPageSchemaForDraft(schema: PageSchema): PageDraftSplitPayload {
  const normalizedSchema = normalizeLocodePageSchema(schema);
  const { state, params, methods, lifecycle } = normalizedSchema;
  const pageDefinition = { ...normalizedSchema } as Record<string, unknown>;
  delete pageDefinition.id;
  delete pageDefinition.name;
  delete pageDefinition.state;
  delete pageDefinition.params;
  delete pageDefinition.methods;
  delete pageDefinition.lifecycle;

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
