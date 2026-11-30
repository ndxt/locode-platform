import { runtimeComponentText } from './i18n';
export type LocodeOptionSource = 'dictionary' | 'unit' | 'user' | 'unitUser';

export interface LocodeOptionQuery {
  source: LocodeOptionSource;
  catalogCode?: string | undefined;
  keyword?: string | undefined;
  unitCode?: string | undefined;
  includeSubUnits?: boolean | undefined;
  formula?: string | undefined;
  formulaCode?: string | undefined;
  calcParams?: Record<string, unknown> | undefined;
  pageNo?: number | undefined;
  pageSize?: number | undefined;
}

export interface LocodeOptionItem {
  value: string;
  label: string;
  group?: string | undefined;
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  searchText: string;
}

export interface LocodeOptionPageDescription {
  pageNo?: number | undefined;
  pageSize?: number | undefined;
  totalRows?: number | undefined;
  [key: string]: unknown;
}

export interface LocodeOptionQueryResult {
  options: LocodeOptionItem[];
  pageDesc?: LocodeOptionPageDescription | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return undefined;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === 'boolean' ? value : undefined;
}

function readResponseError(value: unknown, fallback: string): string {
  if (!isRecord(value)) return fallback;
  return readString(value, 'message') ?? readString(value, 'msg') ?? fallback;
}

function unwrapResponse(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if (typeof value.code === 'number' && value.code !== 0) {
    throw new Error(
      readResponseError(value, runtimeComponentText('optionsFailedCode', { value0: value.code })),
    );
  }
  return Object.prototype.hasOwnProperty.call(value, 'data') ? value.data : value;
}

function normalizeOptions(value: unknown): LocodeOptionItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const optionValue = readString(item, 'value');
    if (!optionValue) return [];
    const label = readString(item, 'label') ?? optionValue;
    const group = readString(item, 'group');
    return [
      {
        value: optionValue,
        label,
        ...(group ? { group } : {}),
        ...(readBoolean(item, 'selected') !== undefined
          ? { selected: readBoolean(item, 'selected') }
          : {}),
        ...(readBoolean(item, 'disabled') !== undefined
          ? { disabled: readBoolean(item, 'disabled') }
          : {}),
        searchText: [label, optionValue, group].filter(Boolean).join(' ').toLowerCase(),
      },
    ];
  });
}

function normalizeRequest(query: LocodeOptionQuery): LocodeOptionQuery {
  const normalized: LocodeOptionQuery = { source: query.source };
  const strings = ['catalogCode', 'keyword', 'unitCode', 'formula', 'formulaCode'] as const;
  strings.forEach((key) => {
    const value = query[key]?.trim();
    if (value) normalized[key] = value;
  });
  if (query.includeSubUnits !== undefined) normalized.includeSubUnits = query.includeSubUnits;
  if (query.calcParams && Object.keys(query.calcParams).length > 0) {
    normalized.calcParams = query.calcParams;
  }
  if (query.pageNo !== undefined) normalized.pageNo = query.pageNo;
  if (query.pageSize !== undefined) normalized.pageSize = query.pageSize;
  return normalized;
}

async function readResponsePayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export class LocodeOptionsClient {
  private readonly requests = new Map<string, Promise<LocodeOptionQueryResult>>();

  constructor(
    private readonly fetcher: typeof fetch,
    private readonly topUnit = '',
    private readonly applicationId = '',
  ) {}

  query(input: LocodeOptionQuery): Promise<LocodeOptionQueryResult> {
    const body = normalizeRequest(input);
    const key = JSON.stringify(body);
    const cached = this.requests.get(key);
    if (cached) return cached;
    const request = this.request(body).catch((error) => {
      this.requests.delete(key);
      throw error;
    });
    this.requests.set(key, request);
    return request;
  }

  clear(): void {
    this.requests.clear();
  }

  private async request(body: LocodeOptionQuery): Promise<LocodeOptionQueryResult> {
    const response = await this.fetcher('/res/options/query', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...body,
        ...(this.applicationId
          ? { applicationId: this.applicationId }
          : { topUnit: this.topUnit || undefined }),
      }),
    });
    const payload = await readResponsePayload(response);
    if (!response.ok) {
      throw new Error(
        readResponseError(
          payload,
          runtimeComponentText('optionsFailedStatus', { value0: response.status }),
        ),
      );
    }
    const data = unwrapResponse(payload);
    if (!isRecord(data)) {
      return { options: [] };
    }
    const rows = data.objList;
    const pageDesc = isRecord(data.pageDesc)
      ? (data.pageDesc as LocodeOptionPageDescription)
      : undefined;
    return {
      options: normalizeOptions(rows),
      ...(pageDesc ? { pageDesc } : {}),
    };
  }
}
