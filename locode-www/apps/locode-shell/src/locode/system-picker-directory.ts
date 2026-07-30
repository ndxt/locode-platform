export interface LocodeUserOption {
  value: string;
  label: string;
  userCode: string;
  userName?: string | undefined;
  loginName?: string | undefined;
  searchText: string;
}

export interface LocodeUnitOption {
  value: string;
  label: string;
  unitCode: string;
  unitName: string;
  parentUnit?: string | undefined;
  searchText: string;
  children?: LocodeUnitOption[];
}

export class LocodeSystemPickerDirectory {
  private usersRequest?: Promise<LocodeUserOption[]> | undefined;
  private unitsRequest?: Promise<LocodeUnitOption[]> | undefined;

  constructor(
    private readonly fetcher: typeof fetch,
    readonly topUnit: string,
  ) {}

  listUsers(): Promise<LocodeUserOption[]> {
    this.usersRequest ??= this.requestList('/sys/user')
      .then(normalizeUserOptions)
      .catch((error) => {
        this.usersRequest = undefined;
        throw error;
      });
    return this.usersRequest;
  }

  listUnits(): Promise<LocodeUnitOption[]> {
    this.unitsRequest ??= this.requestList('/sys/org/list/unit')
      .then(normalizeUnitOptions)
      .then(buildUnitTreeOptions)
      .catch((error) => {
        this.unitsRequest = undefined;
        throw error;
      });
    return this.unitsRequest;
  }

  private async requestList(path: string): Promise<Record<string, unknown>[]> {
    if (!this.topUnit.trim()) {
      throw new Error('缺少租户上下文，无法加载系统人员或机构。');
    }
    const query = new URLSearchParams({
      topUnit: this.topUnit.trim(),
      pageSize: '-1',
    });
    const response = await this.fetcher(`${path}?${query.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const payload = await readResponsePayload(response);
    if (!response.ok) {
      throw new Error(readErrorMessage(payload, `系统目录请求失败（${response.status}）`));
    }
    const data = unwrapLocodeResponse(payload);
    return normalizeRecordList(data);
  }
}

export function normalizeUserOptions(value: unknown): LocodeUserOption[] {
  return normalizeRecordList(value).flatMap((item) => {
    const userCode = readString(item, ['userCode', 'value']);
    if (!userCode) return [];
    const userName = readString(item, ['userName', 'displayName', 'label']);
    const loginName = readString(item, ['loginName', 'username']);
    const label = userName ?? loginName ?? userCode;
    return [
      {
        value: userCode,
        label,
        userCode,
        ...(userName ? { userName } : {}),
        ...(loginName ? { loginName } : {}),
        searchText: [userName, loginName, userCode].filter(Boolean).join(' ').toLowerCase(),
      },
    ];
  });
}

export function normalizeUnitOptions(value: unknown): LocodeUnitOption[] {
  return normalizeRecordList(value).flatMap((item) => {
    const unitCode = readString(item, ['unitCode', 'value']);
    if (!unitCode) return [];
    const unitName = readString(item, ['unitName', 'label']) ?? unitCode;
    const parentUnit = readString(item, ['parentUnit', 'parentId', 'parentUnitCode']);
    return [
      {
        value: unitCode,
        label: unitName,
        unitCode,
        unitName,
        ...(parentUnit ? { parentUnit } : {}),
        searchText: `${unitName} ${unitCode}`.toLowerCase(),
      },
    ];
  });
}

export function buildUnitTreeOptions(options: LocodeUnitOption[]): LocodeUnitOption[] {
  const nodes = new Map(
    options.map((option) => [
      option.unitCode,
      {
        ...option,
        children: [] as LocodeUnitOption[],
      },
    ]),
  );
  const roots: LocodeUnitOption[] = [];

  for (const option of options) {
    const node = nodes.get(option.unitCode)!;
    const parent =
      option.parentUnit && option.parentUnit !== option.unitCode
        ? nodes.get(option.parentUnit)
        : undefined;
    if (parent && !hasAncestor(nodes, parent, option.unitCode)) {
      parent.children!.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots.map(removeEmptyChildren);
}

function hasAncestor(
  nodes: Map<string, LocodeUnitOption>,
  start: LocodeUnitOption,
  targetUnitCode: string,
): boolean {
  const visited = new Set<string>();
  let current: LocodeUnitOption | undefined = start;
  while (current && !visited.has(current.unitCode)) {
    if (current.unitCode === targetUnitCode) return true;
    visited.add(current.unitCode);
    current = current.parentUnit ? nodes.get(current.parentUnit) : undefined;
  }
  return false;
}

function removeEmptyChildren(option: LocodeUnitOption): LocodeUnitOption {
  const children = option.children?.map(removeEmptyChildren) ?? [];
  return {
    value: option.value,
    label: option.label,
    unitCode: option.unitCode,
    unitName: option.unitName,
    ...(option.parentUnit ? { parentUnit: option.parentUnit } : {}),
    searchText: option.searchText,
    ...(children.length ? { children } : {}),
  };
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

function unwrapLocodeResponse(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if (typeof value.code === 'number' && value.code !== 0) {
    throw new Error(readErrorMessage(value, `系统目录请求失败（code=${value.code}）`));
  }
  return Object.prototype.hasOwnProperty.call(value, 'data') ? value.data : value;
}

function readErrorMessage(value: unknown, fallback: string): string {
  if (!isRecord(value)) return fallback;
  return readString(value, ['message', 'msg', 'error']) ?? fallback;
}

function normalizeRecordList(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];
  const nested = value.objList ?? value.rows ?? value.list ?? value.content;
  return Array.isArray(nested) ? nested.filter(isRecord) : [];
}

function readString(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
