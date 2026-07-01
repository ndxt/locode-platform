export const REACT_PAGE_FILE_TYPE = 'react-page';
export const REACT_PAGE_CONFIG_VERSION = 1;

export function buildReactPageDraftPageDefinition(source: string): Record<string, unknown> {
  return {
    body: {
      id: 'root',
      component: 'Container',
      props: {
        style: { minHeight: '100%' },
      },
      children: [],
    },
    config: {
      type: REACT_PAGE_FILE_TYPE,
      version: REACT_PAGE_CONFIG_VERSION,
      source,
    },
  };
}

export function extractReactPageSourceFromDraft(
  draft: Record<string, unknown>,
): string | undefined {
  const rawPageDefinition =
    parseOptionalJsonRecord(draft.pageDefinition) ??
    parseOptionalJsonRecord(draft.appPageDefinition) ??
    parseOptionalJsonRecord(draft.page);
  return extractReactPageSourceFromPageDefinition(rawPageDefinition);
}

export function extractReactPageSourceFromPageDefinition(value: unknown): string | undefined {
  const raw = parseOptionalJsonRecord(value);
  if (!raw) return undefined;
  const pageDefinition = isRecord(raw.page) ? raw.page : raw;
  const config = parseOptionalJsonRecord(pageDefinition.config);
  if (!config) return undefined;
  const type = firstString(config, ['type', 'fileType', 'pageType']);
  if (type !== REACT_PAGE_FILE_TYPE) return undefined;
  return typeof config.source === 'string' ? config.source : undefined;
}

export function isReactPageDraft(draft: Record<string, unknown>): boolean {
  return extractReactPageSourceFromDraft(draft) !== undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function parseOptionalJsonRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
