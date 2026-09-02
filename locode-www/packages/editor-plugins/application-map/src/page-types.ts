import type { ApplicationMapNode } from '@shenbi/application-map';

export interface ApplicationMapPageTypeDefinition {
  value: string;
  label: string;
}

export const APPLICATION_MAP_PAGE_TYPES: readonly ApplicationMapPageTypeDefinition[] = [
  { value: 'list', label: '列表' },
  { value: 'form', label: '表单' },
  { value: 'detail', label: '详情' },
];

const PAGE_TYPE_LABELS = new Map(
  APPLICATION_MAP_PAGE_TYPES.map((definition) => [definition.value, definition.label]),
);

export function getApplicationMapPageType(
  node: Extract<ApplicationMapNode, { kind: 'surface' }>,
): string | undefined {
  const explicit = node.pageType?.trim();
  if (explicit) return explicit;
  const inferred = node.observed?.metadata?.inferredPageType;
  return typeof inferred === 'string' && inferred.trim() ? inferred.trim() : undefined;
}

export function getApplicationMapPageTypeLabel(value: string): string {
  return PAGE_TYPE_LABELS.get(value) ?? value;
}
