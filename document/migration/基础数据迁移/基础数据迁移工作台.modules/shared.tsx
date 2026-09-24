export const API = {
  pause: "31484a67c6b47d3ceaf9d3",
  resume: "a4332a67a6f2ff2fd6bda5",
  stop: "e203fc6ce1f6d487bd5c48",
  overview: "a18840f46c2cad686e74d03d05edefbb",
  configure: "e4426926928e79e6f6cac65e1639f5d9",
  compare: "6e163e7e03a702957ba230a762fa3642",
  differences: "99eccff39b808fc0751c0875a8e45638",
  detail: "61f5090c2bd5fbf3cfaae9d63c4ac4a9",
  decide: "fcd43b2d166d54d811cdef2932ff978f",
  preview: "41bd89c8d4b6b2592086bdc7d77acfcf",
  synchronize: "0fe30eab14d738501b0f7508c3cd6ffc",
  runs: "3f453e6c0a7e894497d4dd61d313bd3d",
  run: "39bef387244676636143f37cbda01bdb",
  results: "d77862c80e3384c772d6d56e3963a0b9",
  retry: "0f4176b61e88b1c23b73422125ada4bd",
  groups: "557706457ceca165780c01acaa8e3ec6",
  groupPreview: "5ce6126b66bc3988642f7bdd1cad00ea",
  groupDecide: "ad2b36c114ab176111f97c8ad0b3b663",
  report: "87c72f5520e2f255466e9ea7ae7001f4",
  workspace: "3fe393cf126749ddb1cc00c0c6b729dd",
  effects: "1d2c1cff41754d5691549701801cf505",
  previewScope: "c3da3da753df4496a9ac4f788601ce3d",
  rulesPreview: "443a3c75599041bb9d8510bc55481efd",
  rulesSave: "91e75a67fb9a419d882e35747c22f272",
} as const;
export type Row = Record<string, any>;
export type Props = {
  React: typeof import("react");
  antd: typeof import("antd");
  icons: typeof import("lucide-react");
  locode: { gateway: (id: string, request?: any) => Promise<any> };
};
export const STAGES = [
  "迁移总览",
  "基础字典",
  "机构树",
  "用户与初始关系",
  "业务角色",
  "其他机构岗位关系",
  "用户角色成员",
];
export const ACTIONS: Row = {
  CREATE: "新增",
  UPDATE: "更新",
  UNCHANGED: "不变",
  PRESERVE: "保留目标",
  SKIP: "暂不迁移",
  FAILED: "失败",
};
export const COLORS: Row = {
  CREATE: "green",
  UPDATE: "blue",
  UNCHANGED: "default",
  PRESERVE: "cyan",
  SKIP: "orange",
  FAILED: "red",
};
export const STATES: Row = {
  NEW: "待新增",
  UPDATE: "可更新",
  EQUAL: "一致",
  TARGET_PRESERVED: "保留目标",
  TARGET_ONLY: "仅目标存在",
  CONFLICT: "冲突",
  DEPENDENCY: "依赖未满足",
  MATCH_REQUIRED: "待匹配",
  READ_FAILED: "读取失败",
  HISTORICAL: "停用 / 历史",
  IGNORED: "已忽略",
  READY: "预检完成",
  RUNNING: "执行中",
  QUEUED: "排队中",
  COMPLETED: "执行完成",
  COMPLETED_WITH_ISSUES: "执行结束，仍有待处理项",
  PAUSING: "正在暂停",
  PAUSED: "已暂停",
  RESUMING: "正在恢复",
  STOPPING: "正在停止",
  STOPPED: "已停止，保留已提交数据",
  PARTIAL: "部分失败",
  FAILED: "失败",
  INTERRUPTED: "中断",
  STALE: "需要重新预检",
  RECOMPARE_REQUIRED: "需要重新预检",
  SUCCESS: "成功",
  SKIPPED: "跳过",
};
export const FIELDS: Row = {
  catalogName: "目录名称",
  catalogType: "目录类型",
  catalogDesc: "目录说明",
  dataValue: "字典名称",
  dataDesc: "说明",
  dataStatus: "状态",
  parentCode: "父项编码",
  extraCode: "扩展编码",
  unitName: "机构名称",
  unitShortName: "简称",
  unitDesc: "机构说明",
  parentUnit: "上级机构",
  unitType: "机构类别",
  unitStatus: "机构状态",
  unitOrder: "排序",
  depNo: "部门编号",
  unitPath: "机构路径",
  loginName: "登录名",
  userName: "姓名",
  userDesc: "用户说明",
  userOrder: "排序",
  userStatus: "账号状态",
  emailId: "邮箱",
  initialRelations: "机构岗位关系",
  unitCode: "机构",
  userCode: "用户",
  userStation: "岗位",
  userRank: "职务",
  isPrimary: "主部门",
  roleCode: "角色",
  roleName: "角色名称",
  roleDesc: "角色说明",
  changeDesc: "变更说明",
  memberCount: "成员数",
};
export const REASONS: Row = {
  MISSING_PARENT: "缺少父机构",
  INITIAL_UNIT_CONFIRMATION: "待确认初始机构关系规则",
  INITIAL_RELATION_REQUIRED: "多个候选，请选择初始关系",
  INITIAL_RELATION_DEPENDENCY: "初始关系的机构或岗位职务尚不可用",
  INITIAL_RELATION_STALE: "初始关系已变化，请重新选择",
  MULTIPLE_PRIMARY_STATIONS: "同一机构有多个主岗位，请选择初始关系",
  DEPENDENCY_MISSING: "来源前置对象缺失，请核对后重新预检",
  DEPENDENCY_CYCLE: "前置关系存在环路",
  READ_FAILED: "来源或目标读取失败",
  IGNORED: "已按确认规则忽略",
  PLANNED_DEPENDENCY: "本次自动补齐",
  MAPPED_TARGET_MISSING: "已关联的目标记录不存在",
  NO_INITIAL_UNIT: "缺少初始机构关系",
  MULTIPLE_PRIMARY: "多个主部门",
  MATCH_REQUIRED: "确认匹配候选",
  CROSS_TENANT_LOGIN: "登录名属于其他租户",
  DUPLICATE_LOGIN: "登录名重复",
  DUPLICATE_SOURCE_KEY: "来源主键重复",
  DICTIONARY_STATUS_SEMANTICS: "确认字典状态含义",
  DICTIONARY_PARENT_MISSING: "字典父项缺失",
  DICTIONARY_CYCLE: "核对字典层级环路",
  DEPENDENCY: "前置对象尚不可迁移",
  FINITE_ROLE_PERIOD: "有限期授权不能转为永久授权",
  PRIMARY_KEY_EQUIVALENT: "主键按目标库规则等价（如大小写不同）",
  INACTIVE_EXCLUDED: "按规则排除停用记录",
  PRIMARY_KEY_OCCUPIED: "主键已被其他范围占用",
  INVALID_PRIMARY_KEY: "主键格式不兼容",
  BUILTIN_PROTECTED: "目标内置数据受保护",
  STATUS_CHANGE_REVIEW: "确认停用状态变化",
  CATALOG_SEMANTICS: "确认目录类型含义",
  CONFLICT: "确认两边字段差异",
  NATIVE_CATALOG_MISSING: "原生目录缺失",
  INACTIVE_DEPENDENCY: "前置对象已停用，未包含停用数据",
  DEPENDENCY_NOT_COMPLETED: "前置对象未成功迁移",
};
export const CATEGORIES = [
  { value: "ALL", label: "全部目录" },
  { value: "ORDINARY", label: "普通字典" },
  { value: "ST", label: "岗位" },
  { value: "RT", label: "职务" },
  { value: "DT", label: "机构类别" },
];
export const text = (value: any): string =>
  value == null || value === ""
    ? "—"
    : Array.isArray(value)
      ? value.map(text).join("；")
      : typeof value === "object"
        ? Object.entries(value)
            .map(([k, v]) => `${FIELDS[k] || k}：${text(v)}`)
            .join(" / ")
        : String(value);
export function valuesEqual(a: any, b: any) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}
export function ValueLines({ React, antd, value, other, fields }: any) {
  const { Typography } = antd;
  const { Text } = Typography;
  const keys =
    fields ||
    Object.keys(value || {}).filter((k) => !k.startsWith("_") && FIELDS[k]);
  if (!value || !Object.keys(value).length)
    return <Text type="secondary">尚不存在</Text>;
  return (
    <div>
      {keys.map(
        (key: string) =>
          value[key] !== undefined && (
            <div
              key={key}
              style={{
                fontSize: 12,
                margin: "4px 0",
                padding: "2px 4px",
                borderRadius: 4,
                background:
                  other && !valuesEqual(value[key], other[key])
                    ? "#fff7e6"
                    : undefined,
              }}
            >
              <Text type="secondary">{FIELDS[key] || key}：</Text>
              <span style={{ wordBreak: "break-word" }}>
                {text(value[key])}
              </span>
            </div>
          ),
      )}
    </div>
  );
}
export function treeRows(rows: Row[], mode = "source") {
  const nodes = new Map<string, Row>();
  rows.forEach((row) => {
    const d = row.data || {};
    const key =
      mode === "source"
        ? d.sourceKey || d.targetKey
        : d.targetKey || d.plannedTargetKey || d.sourceKey;
    if (key) nodes.set(key, { ...row, key: row.id, children: [] });
  });
  const roots: Row[] = [];
  nodes.forEach((row, key) => {
    const d = row.data;
    const parent =
      mode === "source"
        ? d.sourceParentKey
        : mode === "expected"
          ? d.expectedAfter?.parentUnit
          : d.targetParentKey;
    const p = nodes.get(parent);
    let cursor = p;
    const visited = new Set([key]);
    let cyclic = false;
    while (cursor) {
      const id =
        mode === "source" ? cursor.data.sourceKey : cursor.data.targetKey;
      if (visited.has(id)) {
        cyclic = true;
        break;
      }
      visited.add(id);
      const next = nodes.get(
        mode === "source"
          ? cursor.data.sourceParentKey
          : mode === "expected"
            ? cursor.data.expectedAfter?.parentUnit
            : cursor.data.targetParentKey,
      );
      // Native tenant roots may use their own code as the parent sentinel.
      if (next === cursor) break;
      cursor = next;
    }
    if (p && !cyclic) p.children.push(row);
    else roots.push(row);
  });
  nodes.forEach((row) => {
    if (!row.children.length) delete row.children;
  });
  return roots;
}

/** Suggest a pair for explicit confirmation; never persist or merge merely by name. */
export function suggestUnitRoots(overview: Row, requestedSource?: string) {
  const units: Row[] = overview.sourceUnits?.rows || [];
  const codes = new Set(units.map((u) => u.unitcode));
  const roots = units.filter(
    (u) =>
      !u.parentunit || u.parentunit === u.unitcode || !codes.has(u.parentunit),
  );
  const saved = overview.configuration?.data?.roots || {};
  const configured = { ...saved, ...(overview.configuration?.data?.rootPlacements || {}) };
  const source =
    requestedSource ||
    (roots.length === 1
      ? roots[0].unitcode
      : Object.keys(configured).length === 1
        ? Object.keys(configured)[0]
        : undefined);
  const placement = overview.configuration?.data?.rootPlacements?.[source];
  return {
    source,
    target: saved[source] || placement?.parentUnit,
    mode: saved[source] ? "BIND" : placement?.mode || "ROOT",
  };
}
