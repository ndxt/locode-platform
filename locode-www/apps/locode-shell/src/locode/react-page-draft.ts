export const REACT_PAGE_FILE_TYPE = 'react-page';
export const REACT_PAGE_CONFIG_VERSION = 2;

export interface ReactPageProjectDraft {
  source: string;
  entryFileName: string;
  modules: Record<string, string>;
}

export interface BuildReactPageDraftOptions {
  pageDefinition?: Record<string, unknown> | undefined;
  entry?: string | undefined;
  modules?: Record<string, string> | undefined;
}

export function buildReactPageDraftPageDefinition(
  source: string,
  options: BuildReactPageDraftOptions = {},
): Record<string, unknown> {
  const modules = normalizeReactPageModules(options.modules);
  const previous = options.pageDefinition ?? {};
  const config = isRecord(previous.config) ? { ...previous.config } : {};
  delete config.modules;
  delete config.entry;
  return {
    ...previous,
    body: {
      id: 'root',
      component: 'Container',
      props: {
        style: { minHeight: '100%' },
      },
      children: [],
    },
    config: {
      ...config,
      type: REACT_PAGE_FILE_TYPE,
      version: modules && Object.keys(modules).length > 0 ? REACT_PAGE_CONFIG_VERSION : 1,
      source,
      ...(options.entry ? { entry: options.entry } : {}),
      ...(modules && Object.keys(modules).length > 0 ? { modules } : {}),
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

export function extractReactPageProjectFromDraft(
  draft: Record<string, unknown>,
): ReactPageProjectDraft | undefined {
  const rawPageDefinition =
    parseOptionalJsonRecord(draft.pageDefinition) ??
    parseOptionalJsonRecord(draft.appPageDefinition) ??
    parseOptionalJsonRecord(draft.page);
  return extractReactPageProjectFromPageDefinition(rawPageDefinition);
}

export function extractReactPageProjectFromPageDefinition(
  value: unknown,
): ReactPageProjectDraft | undefined {
  const raw = parseOptionalJsonRecord(value);
  if (!raw) return undefined;
  const pageDefinition = isRecord(raw.page) ? raw.page : raw;
  const config = parseOptionalJsonRecord(pageDefinition.config);
  if (!config) return undefined;
  const type = firstString(config, ['type', 'fileType', 'pageType']);
  if (type !== REACT_PAGE_FILE_TYPE || typeof config.source !== 'string') return undefined;
  const entry = firstString(config, ['entry', 'entryFileName']) ?? 'react-page.page.tsx';
  return {
    source: config.source,
    entryFileName: entry,
    modules: normalizeReactPageModules(config.modules) ?? {},
  };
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

function normalizeReactPageModules(value: unknown): Record<string, string> | undefined {
  const raw = parseOptionalJsonRecord(value);
  if (!raw) return undefined;
  const modules: Record<string, string> = {};
  for (const [key, moduleSource] of Object.entries(raw)) {
    if (typeof moduleSource === 'string') {
      modules[key] = moduleSource;
    }
  }
  return modules;
}
