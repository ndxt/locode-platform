/** Semantic workspace document types. Formats and extensions are derived, never persisted twice. */
export const DOC_TYPE_DEFINITIONS = {
  page: { format: 'json', extension: '.page.json' },
  mobile: { format: 'json', extension: '.mobile.json' },
  api: { format: 'json', extension: '.api.json' },
  flow: { format: 'json', extension: '.flow.json' },
  tableDesign: { format: 'json', extension: '.db.json' },
  dict: { format: 'json', extension: '.dict.json' },
  menu: { format: 'json', extension: '.menu.json' },
  requirement: { format: 'markdown', extension: '.md' },
  plan: { format: 'markdown', extension: '.md' },
  ontology: { format: 'json', extension: '.ontology.json' },
  ontoCandidate: { format: 'json', extension: '.onto-candidate.json' },
  'react-page': { format: 'tsx', extension: '.page.tsx' },
  'react-page-module': { format: 'tsx', extension: '.tsx' },
} as const;

export type DocType = keyof typeof DOC_TYPE_DEFINITIONS;
export type PageSchemaDocType = 'page' | 'mobile';
export type MarkdownDocType = 'requirement' | 'plan';
export type DocumentFormat = (typeof DOC_TYPE_DEFINITIONS)[DocType]['format'];

export const DOC_TYPE_EXTENSIONS = Object.fromEntries(
  Object.entries(DOC_TYPE_DEFINITIONS).map(([type, definition]) => [type, definition.extension]),
) as Record<DocType, string>;

export function isDocType(value: unknown): value is DocType {
  return typeof value === 'string' && Object.hasOwn(DOC_TYPE_DEFINITIONS, value);
}

export function isMarkdownDocType(value: unknown): value is MarkdownDocType {
  return value === 'requirement' || value === 'plan';
}

export function isPageSchemaDocType(value: unknown): value is PageSchemaDocType {
  return value === 'page' || value === 'mobile';
}
