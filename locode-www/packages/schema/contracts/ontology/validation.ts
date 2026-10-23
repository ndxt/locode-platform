import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import ontologySchema from './ontology-schema-v1.json';

export const ONTOLOGY_RULES_VERSION = '2026-10-23.2';
export type OntologyLocale = 'zh-CN' | 'en-US';
export interface OntologyDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
  source?: { details?: string[]; [key: string]: unknown };
  fileId?: string;
  localPath?: string;
  related?: { kind: string; id: string; localPath?: string }[];
}
export interface OntologyValidationSource {
  fileId: string;
  name: string;
  group: string;
  definition: unknown;
}
export interface OntologyBodyValidationResult {
  rulesVersion: string;
  definition: Record<string, unknown>;
  sources: OntologyValidationSource[];
  diagnostics: OntologyDiagnostic[];
}
export interface OntologyValidationOptions {
  locale?: OntologyLocale | undefined;
}
type Json = Record<string, unknown>;
const record = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Json => (record(v) ? v : {});
const rows = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const present = (v: unknown): v is string => typeof v === 'string' && Boolean(v.trim());
const clone = <T>(v: T): T => structuredClone(v);
const mergedFields = [
  'objects',
  'links',
  'actions',
  'policies',
  'lifecycles',
  'functions',
  'projections',
];
const identityFields = [
  'groups',
  'objects',
  'valueTypes',
  'links',
  'functions',
  'lifecycles',
  'actions',
  'policies',
];
let compiled: { root: ValidateFunction; group: ValidateFunction } | undefined;

function validators() {
  if (compiled) return compiled;
  const schema: Json = ontologySchema;
  const ajv = new Ajv2020({ allErrors: true, strict: false, validateFormats: true });
  ajv.addKeyword({ keyword: 'x-diagnostic-severity', schemaType: 'string', valid: true });
  ajv.addKeyword({ keyword: 'x-diagnostic-code', schemaType: 'string', valid: true });
  addFormats(ajv);
  const group = clone(schema);
  delete group.$id;
  delete group.required;
  delete obj(obj(group.properties).version).required;
  compiled = { root: ajv.compile(schema), group: ajv.compile(group) };
  return compiled;
}
function resolve(shape: Json, root: Json): Json {
  const ref = text(shape.$ref);
  return ref.startsWith('#/')
    ? obj(
        ref
          .slice(2)
          .split('/')
          .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'))
          .reduce<unknown>((v, key) => obj(v)[key], root),
      )
    : shape;
}
function pointerParts(pointer: string): string[] {
  return pointer
    ? pointer
        .slice(1)
        .split('/')
        .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'))
    : [];
}
function pathAt(parts: string[]) {
  return '$' + parts.map((s) => (/^\d+$/.test(s) ? `[${s}]` : `.${s}`)).join('');
}
function valueAt(value: unknown, parts: string[]): unknown {
  return parts.reduce<unknown>(
    (v, key) => (Array.isArray(v) ? v[Number(key)] : obj(v)[key]),
    value,
  );
}
function diagnosticPolicy(root: Json, value: unknown, parts: string[]) {
  let shape = root;
  let policy:
    | { severity: OntologyDiagnostic['severity']; code: string; path: string; type: unknown }
    | undefined;
  for (let i = 0; i <= parts.length; i++) {
    const resolved = resolve(shape, root);
    const declared = shape['x-diagnostic-severity'] ?? resolved['x-diagnostic-severity'];
    if (declared !== undefined) {
      const ownValue = valueAt(value, parts.slice(0, i));
      policy = {
        severity:
          declared === 'warning' && resolved.type === 'object' && !record(ownValue)
            ? 'error'
            : (declared as OntologyDiagnostic['severity']),
        code: text(shape['x-diagnostic-code'] ?? resolved['x-diagnostic-code']) || 'ONT-SCH-101',
        path: pathAt(parts.slice(0, i)),
        type: resolved.type,
      };
    }
    if (i === parts.length) break;
    shape = /^\d+$/.test(parts[i]!)
      ? obj(resolved.items)
      : obj(obj(resolved.properties)[parts[i]!]);
    if (!Object.keys(shape).length) break;
  }
  return policy;
}
function schemaReason(error: ErrorObject, locale: OntologyLocale) {
  const parts = pointerParts(error.instancePath);
  const zh = locale === 'zh-CN';
  const p = error.params;
  if (error.keyword === 'required') {
    parts.push(String(p.missingProperty));
    return `${pathAt(parts)}: ${zh ? '缺少必填属性' : 'required property is missing'}`;
  }
  if (error.keyword === 'additionalProperties') {
    parts.push(String(p.additionalProperty));
    return `${pathAt(parts)}: ${zh ? '架构未定义此附加属性' : 'additional property is not allowed'}`;
  }
  const path = pathAt(parts);
  switch (error.keyword) {
    case 'type':
      return `${path}: ${zh ? '应为' : 'expected'} ${p.type}`;
    case 'enum':
      return `${path}: ${zh ? '必须是以下值之一' : 'must be one of'} ${JSON.stringify(p.allowedValues)}`;
    case 'const':
      return `${path}: ${zh ? '必须为' : 'must equal'} ${JSON.stringify(p.allowedValue)}`;
    case 'minLength':
      return `${path}: ${zh ? '长度至少为' : 'length must be at least'} ${p.limit}`;
    case 'pattern':
      return `${path}: ${zh ? '必须符合模式' : 'must match pattern'} ${p.pattern}`;
    default:
      return `${path}: ${zh ? '不符合结构约束' : 'does not satisfy'} ${error.keyword}${error.message ? ` (${error.message})` : ''}`;
  }
}
const trackingMessage = (zh: boolean) =>
  zh
    ? '实现关联待核实；这不表示动作未实现。原始关联信息已保留；可在实现核对时确认，也可保留为待确认线索。'
    : 'Implementation association needs verification; this does not mean the action is unimplemented. Original content is preserved and can remain as a clue pending verification.';

/** The Schema and all document-only rules run identically in browsers, Node and the standalone Skill. */
export function validateOntologySources(
  sources: OntologyValidationSource[],
  options: OntologyValidationOptions = {},
): OntologyBodyValidationResult {
  const locale = options.locale ?? 'zh-CN';
  const zh = locale === 'zh-CN';
  const schema: Json = ontologySchema;
  const compiled = validators();
  const diagnostics: OntologyDiagnostic[] = [];
  const parsed = [...sources]
    .sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : 0))
    .map((source) => {
      let definition: unknown;
      try {
        definition =
          typeof source.definition === 'string' ? JSON.parse(source.definition) : source.definition;
      } catch {
        definition = undefined;
      }
      if (!record(definition)) {
        diagnostics.push({
          severity: 'error',
          code: 'ONT-SCH-101',
          path: '$',
          localPath: '$',
          fileId: source.fileId,
          message: zh
            ? '本体正文不是有效的 JSON 对象'
            : 'Ontology content must be a valid JSON object',
          source: { rule: 'OntologySchema', group: source.group },
        });
        return { ...source, definition: undefined };
      }
      const validate = source.group ? compiled.group : compiled.root;
      validate(definition);
      const tracking = new Map<string, OntologyDiagnostic>();
      for (const error of validate.errors ?? []) {
        // Ajv emits this summary as well as the concrete failed conditional branch.
        if (error.keyword === 'if') continue;
        const policy = diagnosticPolicy(schema, definition, pointerParts(error.instancePath));
        const detail = schemaReason(error, locale);
        if (policy?.severity === 'warning') {
          const key = `${policy.code}:${policy.path}`;
          let item = tracking.get(key);
          if (!item) {
            item = {
              severity: 'warning',
              code: policy.code,
              path: policy.path,
              localPath: policy.path,
              fileId: source.fileId,
              message:
                policy.code === 'ONT-IMPL-407'
                  ? trackingMessage(zh)
                  : zh
                    ? '关联信息待核实；原始内容已保留'
                    : 'Association needs verification; original content is preserved',
              source: { rule: 'OntologySchema', group: source.group, details: [] },
            };
            tracking.set(key, item);
          }
          if (!item.source!.details!.includes(detail)) item.source!.details!.push(detail);
        } else {
          const path =
            policy?.severity === 'error' ? policy.path : pathAt(pointerParts(error.instancePath));
          diagnostics.push({
            severity: 'error',
            code:
              policy?.severity === 'error'
                ? policy.code === 'ONT-IMPL-407'
                  ? 'ONT-SCH-101'
                  : policy.code
                : 'ONT-SCH-101',
            path,
            localPath: path,
            fileId: source.fileId,
            message: detail,
            source: { rule: 'OntologySchema', group: source.group },
          });
        }
      }
      diagnostics.push(...tracking.values());
      scanCredentials(definition, diagnostics, source, zh);
      return { ...source, definition };
    });
  const root = parsed.find((s) => !s.group);
  if (!root)
    diagnostics.push({
      severity: 'error',
      code: 'ONT-SCH-101',
      path: '$',
      message: zh ? '缺少本体根文档' : 'Ontology root document is missing',
    });
  const groupIds = new Set<string>();
  for (const source of parsed) {
    if (groupIds.has(source.group))
      diagnostics.push({
        severity: 'error',
        code: 'ONT-SEM-001',
        path: '$.x-ontology-group',
        fileId: source.fileId,
        localPath: '$.x-ontology-group',
        message: zh
          ? `本体分组身份重复：${source.group}`
          : `Duplicate ontology group identity: ${source.group}`,
      });
    groupIds.add(source.group);
  }
  const definition = mergeSources(parsed);
  const readable = obj(readableValue(definition, schema, schema));
  // Merge omits malformed source collections. Do not interpret an unreadable collection as
  // evidence that every reference is absent when no healthy peer supplies that collection.
  for (const field of mergedFields) {
    if (
      parsed.some((s) => s.definition && Object.hasOwn(s.definition, field)) &&
      !parsed.some((s) => Array.isArray(s.definition?.[field]))
    )
      readable[field] = null;
  }
  const bodyDiagnostics: OntologyDiagnostic[] = [];
  const add = (
    code: string,
    path: string,
    cn: string,
    en: string,
    severity: OntologyDiagnostic['severity'] = 'warning',
    related?: OntologyDiagnostic['related'],
  ) => {
    bodyDiagnostics.push({
      severity,
      code,
      path,
      message: zh ? cn : en,
      source: { rule: 'OntologyBody' },
      ...(related ? { related } : {}),
    });
  };
  validateIdentities(readable, add);
  validateReferences(readable, add);
  validateSemantics(readable, add);
  attribute(bodyDiagnostics, parsed, definition);
  diagnostics.push(...bodyDiagnostics);
  const severity = { error: 0, warning: 1, info: 2 };
  diagnostics.sort(
    (a, b) =>
      severity[a.severity] - severity[b.severity] ||
      a.code.localeCompare(b.code) ||
      a.path.localeCompare(b.path) ||
      a.message.localeCompare(b.message),
  );
  return { rulesVersion: ONTOLOGY_RULES_VERSION, definition, sources, diagnostics };
}

type ParsedSource = Omit<OntologyValidationSource, 'definition'> & { definition: Json | undefined };
function mergeSources(sources: ParsedSource[]): Json {
  const merged = clone(sources.find((s) => !s.group)?.definition ?? {});
  for (const key of mergedFields)
    if (Object.hasOwn(merged, key) && !Array.isArray(merged[key])) merged[key] = [];
  if (Object.hasOwn(merged, 'provenance') && !record(merged.provenance)) merged.provenance = {};
  for (const [key, value] of Object.entries(obj(merged.provenance)))
    if (!record(value)) delete obj(merged.provenance)[key];
  for (const source of sources) {
    if (!source.group || !source.definition) continue;
    for (const key of mergedFields)
      if (Array.isArray(source.definition[key]))
        merged[key] = [
          ...(Array.isArray(merged[key]) ? (merged[key] as unknown[]) : []),
          ...clone(source.definition[key] as unknown[]),
        ];
    for (const [category, entries] of Object.entries(obj(source.definition.provenance)))
      if (record(entries)) {
        if (!record(merged.provenance)) merged.provenance = {};
        obj(merged.provenance)[category] = {
          ...obj(obj(merged.provenance)[category]),
          ...clone(entries),
        };
      }
  }
  return merged;
}
function readableValue(value: unknown, shape: Json, root: Json): unknown {
  shape = resolve(shape, root);
  const valid =
    shape.type === 'object'
      ? record(value)
      : shape.type === 'array'
        ? Array.isArray(value)
        : shape.type === 'string'
          ? typeof value === 'string'
          : shape.type === 'boolean'
            ? typeof value === 'boolean'
            : shape.type === 'number'
              ? typeof value === 'number' && Number.isFinite(value)
              : shape.type === 'integer'
                ? Number.isInteger(value)
                : true;
  if (!valid || (Array.isArray(shape.enum) && !shape.enum.includes(value))) return null;
  if (record(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => {
        const childShape = obj(shape.properties)[key] ?? shape.additionalProperties;
        return [key, record(childShape) ? readableValue(child, childShape, root) : child];
      }),
    );
  if (Array.isArray(value) && record(shape.items))
    return value.map(
      (child) =>
        readableValue(child, shape.items as Json, root) ??
        (resolve(shape.items as Json, root).type === 'object' ? {} : null),
    );
  return value;
}

type Add = (
  code: string,
  path: string,
  cn: string,
  en: string,
  severity?: OntologyDiagnostic['severity'],
  related?: OntologyDiagnostic['related'],
) => void;
function uniqueMap(value: unknown) {
  const result = new Map<string, Json>();
  const duplicates = new Set<string>();
  for (const row of rows(value))
    if (present(row.id)) {
      if (result.has(row.id)) duplicates.add(row.id);
      else result.set(row.id, row);
    }
  for (const key of duplicates) result.delete(key);
  return result;
}
function knownIds(owner: Json, field: string): Set<string> | undefined {
  return Object.hasOwn(owner, field) && !Array.isArray(owner[field])
    ? undefined
    : new Set(uniqueMap(owner[field]).keys());
}
function validateIdentities(model: Json, add: Add) {
  const collection = (value: unknown, path: string) => {
    const seen = new Map<string, number>();
    rows(value).forEach((row, i) => {
      if (!present(row.id)) return;
      const first = seen.get(row.id);
      if (first !== undefined)
        add(
          'ONT-SEM-001',
          `${path}[${i}].id`,
          `${path} 中 ID ${row.id} 重复，首次位于索引 ${first}`,
          `Duplicate ID ${row.id} in ${path}; first declared at index ${first}`,
          'error',
        );
      else seen.set(row.id, i);
    });
  };
  for (const field of identityFields) collection(model[field], field);
  rows(model.objects).forEach((o, i) => collection(o.properties, `objects[${i}].properties`));
  rows(model.lifecycles).forEach((o, i) =>
    collection(o.transitions, `lifecycles[${i}].transitions`),
  );
  const names = new Map<string, string>();
  for (const o of rows(model.objects)) {
    if (!present(o.id)) continue;
    for (const name of new Set(
      [o.displayName, ...(Array.isArray(o.aliases) ? o.aliases : [])].filter(present),
    )) {
      const previous = names.get(name);
      if (previous && previous !== o.id)
        add(
          'ONT-SEM-108',
          `objects.${o.id}`,
          `对象 ${o.id} 与 ${previous} 的显示名或别名重叠：${name}`,
          `Objects ${o.id} and ${previous} share a display name or alias: ${name}`,
        );
      else names.set(name, o.id);
    }
  }
}
function validateReferences(model: Json, add: Add) {
  const ids = Object.fromEntries(identityFields.map((field) => [field, knownIds(model, field)]));
  const check = (known: Set<string> | undefined, ref: unknown, path: string, kind: string) => {
    if (known && present(ref) && !known.has(ref))
      add(
        'ONT-REF-202',
        path,
        `悬空引用：${path} 指向不存在或不唯一的 ${kind} ${ref}`,
        `Dangling reference: ${path} points to absent or non-unique ${kind} ${ref}`,
        'error',
      );
  };
  for (const o of rows(model.objects)) {
    const path = `objects.${text(o.id)}`;
    check(ids.groups, o.group, `${path}.group`, 'group');
    if (Array.isArray(obj(o.key).properties))
      (obj(o.key).properties as unknown[]).forEach((p, i) =>
        check(knownIds(o, 'properties'), p, `${path}.key.properties[${i}]`, 'property'),
      );
    for (const p of rows(o.properties)) {
      const propertyPath = `${path}.properties.${text(p.id)}`;
      check(ids.valueTypes, p.enumRef, `${propertyPath}.enumRef`, 'valueType');
      check(
        ids.functions,
        obj(p.computed).functionRef,
        `${propertyPath}.computed.functionRef`,
        'function',
      );
    }
    if (Array.isArray(o.policyRefs))
      o.policyRefs.forEach((p, i) => check(ids.policies, p, `${path}.policyRefs[${i}]`, 'policy'));
  }
  for (const link of rows(model.links)) {
    const path = `links.${text(link.id)}`;
    check(ids.objects, link.from, `${path}.from`, 'object');
    check(ids.objects, link.to, `${path}.to`, 'object');
    check(ids.groups, link.group, `${path}.group`, 'group');
  }
  rows(model.policies).forEach((p, i) =>
    check(ids.objects, p.object, `policies[${i}].object`, 'object'),
  );
  for (const a of rows(model.actions)) {
    const path = `actions.${text(a.id)}`;
    check(ids.objects, a.target, `${path}.target`, 'object');
    check(ids.policies, obj(a.security).policy, `${path}.security.policy`, 'policy');
    check(ids.groups, a.group, `${path}.group`, 'group');
    if (obj(a.implementation).kind === 'function')
      check(
        ids.functions,
        obj(a.implementation).functionRef,
        `${path}.implementation.functionRef`,
        'function',
      );
  }
  const objects = uniqueMap(model.objects);
  for (const lifecycle of rows(model.lifecycles)) {
    const path = `lifecycles.${text(lifecycle.id)}`;
    check(ids.objects, lifecycle.object, `${path}.object`, 'object');
    const object = objects.get(text(lifecycle.object));
    if (object)
      check(
        knownIds(object, 'properties'),
        lifecycle.stateProperty,
        `${path}.stateProperty`,
        'property',
      );
    for (const t of rows(lifecycle.transitions))
      check(ids.actions, t.action, `${path}.transitions.${text(t.id)}.action`, 'action');
  }
  rows(model.projections).forEach((p, i) => {
    const path = `projections[${i}]`;
    check(ids.objects, p.object, `${path}.object`, 'object');
    check(ids.actions, p.action, `${path}.action`, 'action');
    if (Array.isArray(p.actions))
      p.actions.forEach((a, j) => check(ids.actions, a, `${path}.actions[${j}]`, 'action'));
    check(knownIds(model, 'lifecycles'), p.lifecycle, `${path}.lifecycle`, 'lifecycle');
  });
}
function display(entry: Json | undefined, id: unknown) {
  const name = entry?.displayName;
  return present(name) && name !== id ? `${name} (${text(id)})` : text(id);
}
function validateSemantics(model: Json, add: Add) {
  const objects = uniqueMap(model.objects),
    actions = uniqueMap(model.actions),
    policies = uniqueMap(model.policies),
    links = knownIds(model, 'links');
  const lifecycles = new Map(
    rows(model.lifecycles)
      .filter((l) => present(l.object))
      .map((l) => [text(l.object), l]),
  );
  for (const l of rows(model.lifecycles)) {
    const path = `lifecycles.${text(l.id)}`;
    const states = new Set(Array.isArray(l.states) ? l.states.filter(present) : []);
    const checkState = (state: unknown, suffix: string) => {
      if (states.size && present(state) && !states.has(state))
        add(
          'ONT-SEM-106',
          path + suffix,
          `生命周期状态 ${state} 未在 states 中声明`,
          `Lifecycle state ${state} is not declared in states`,
        );
    };
    checkState(l.initial, '.initial');
    rows(l.transitions).forEach((t, i) => {
      const action = actions.get(text(t.action));
      if (action && l.object !== action.target)
        add(
          'ONT-SEM-107',
          `${path}.transitions[${i}].action`,
          `生命周期转换引用的动作目标 ${text(action.target)} 与生命周期对象 ${text(l.object)} 不一致`,
          `Transition action target ${text(action.target)} differs from lifecycle object ${text(l.object)}`,
          'warning',
          [{ kind: 'action', id: text(action.id) }],
        );
      checkState(t.to, `.transitions[${i}].to`);
      if (Array.isArray(t.from))
        t.from.forEach((s, j) => checkState(s, `.transitions[${i}].from[${j}]`));
    });
  }
  for (const a of rows(model.actions)) {
    const path = `actions.${text(a.id)}`;
    const policy = policies.get(text(obj(a.security).policy));
    if (policy && present(a.target) && present(policy.object) && a.target !== policy.object) {
      const target = display(objects.get(text(a.target)), a.target),
        policyName = display(policy, policy.id),
        policyTarget = display(objects.get(text(policy.object)), policy.object);
      add(
        'ONT-SEM-109',
        `${path}.security.policy`,
        `动作关联对象：${target}；权限策略 ${policyName} 关联对象：${policyTarget}。合理的跨对象关联可以保留；请确认业务关系与实际权限检查。模型声明不授予访问或执行权限。`,
        `Action object: ${target}; permission policy ${policyName} object: ${policyTarget}. A reasonable cross-object association may be retained; confirm the business relationship and actual permission checks. Model declarations do not grant access or execution permission.`,
        'warning',
        [{ kind: 'policy', id: text(policy.id) }],
      );
    }
    rows(a.effects).forEach((e, i) => {
      const ep = `${path}.effects[${i}]`;
      if (
        (a.kind === 'query' || obj(a.security).risk === 'read') &&
        ['state', 'property', 'link'].includes(text(e.kind))
      )
        add(
          'ONT-IMPL-403',
          ep,
          `只读动作声明了 ${text(e.kind)} 修改效果，请复核业务意图`,
          `Read-only action declares a ${text(e.kind)} write effect; review the business intent`,
          'warning',
          [{ kind: 'action', id: text(a.id) }],
        );
      if (e.kind === 'link' && links && present(e.link) && !links.has(e.link))
        add(
          'ONT-REF-202',
          `${ep}.link`,
          `动作 effect 引用的关系 ${e.link} 不存在或不唯一`,
          `Action effect link ${e.link} is absent or non-unique`,
          'error',
        );
      if (
        e.kind === 'property' &&
        present(e.property) &&
        !(Object.hasOwn(model, 'objects') && !Array.isArray(model.objects))
      ) {
        const split = e.property.indexOf('.');
        const objectId = split > 0 ? e.property.slice(0, split) : text(a.target);
        const propertyId = split > 0 ? e.property.slice(split + 1) : e.property;
        const object = objects.get(objectId);
        if (
          (!object || knownIds(object, 'properties')) &&
          !knownIds(object ?? {}, 'properties')?.has(propertyId)
        )
          add(
            'ONT-REF-202',
            `${ep}.property`,
            `动作 effect 引用的属性 ${objectId}.${propertyId} 不存在或不唯一`,
            `Action effect property ${objectId}.${propertyId} is absent or non-unique`,
            'error',
            [{ kind: 'object', id: objectId }],
          );
      }
      if (e.kind === 'state') {
        const lifecycle = lifecycles.get(text(a.target));
        if (!lifecycle) return;
        if (present(e.property) && e.property !== lifecycle.stateProperty)
          add(
            'ONT-SEM-003',
            `${ep}.property`,
            `动作 ${text(a.id)} 的状态 effect 属性 ${e.property} 与生命周期状态属性 ${text(lifecycle.stateProperty)} 不一致`,
            `Action ${text(a.id)} state effect property ${e.property} differs from lifecycle state property ${text(lifecycle.stateProperty)}`,
          );
        if (
          present(e.to) &&
          Array.isArray(lifecycle.transitions) &&
          !rows(lifecycle.transitions).some((t) => t.action === a.id && t.to === e.to)
        )
          add(
            'ONT-SEM-106',
            `${ep}.to`,
            `动作 ${text(a.id)} 声明迁移到状态 ${e.to}，但生命周期中没有匹配的 transition`,
            `Action ${text(a.id)} declares target state ${e.to} without a matching lifecycle transition`,
          );
      }
    });
  }
  for (const f of rows(model.functions)) {
    const impl = obj(f.implementation);
    const required =
      impl.kind === 'expression'
        ? 'expression'
        : impl.kind === 'dde-api'
          ? 'optApiId'
          : impl.kind === 'builtin'
            ? 'builtinName'
            : undefined;
    if (required && !present(impl[required]))
      add(
        'ONT-IMPL-405',
        `functions.${text(f.id)}.implementation.${required}`,
        `函数 ${text(f.id)} 的 ${text(impl.kind)} 实现缺少 ${required}`,
        `Function ${text(f.id)} ${text(impl.kind)} implementation is missing ${required}`,
        'warning',
        [{ kind: 'function', id: text(f.id) }],
      );
  }
}
function scanCredentials(
  model: Json,
  diagnostics: OntologyDiagnostic[],
  source: OntologyValidationSource,
  zh: boolean,
) {
  const scan = (value: unknown, path: string) => {
    if (
      typeof value === 'string' &&
      /(password|passwd|token|secret|apikey|api_key|privatekey)\s*[=:]\s*['"]/i.test(value)
    )
      diagnostics.push({
        severity: 'error',
        code: 'ONT-SEC-501',
        path,
        fileId: source.fileId,
        localPath: path,
        message: zh
          ? `定义包含凭据字面量（${path}），请使用安全引用`
          : `Definition contains a credential literal (${path}); use a secure reference`,
        source: { rule: 'OntologyCredentials', group: source.group },
      });
    else if (record(value))
      for (const [key, child] of Object.entries(value)) scan(child, `${path}.${key}`);
    else if (Array.isArray(value)) value.forEach((child, i) => scan(child, `${path}[${i}]`));
  };
  rows(model.objects).forEach((o, i) =>
    rows(o.properties).forEach((p, j) =>
      scan(obj(p.computed).expression, `objects[${i}].properties[${j}].computed.expression`),
    ),
  );
  rows(model.functions).forEach((f, i) => scan(f.implementation, `functions[${i}].implementation`));
  rows(model.actions).forEach((a, i) => {
    for (const key of ['implementation', 'security', 'idempotency', 'audit'])
      scan(a[key], `actions[${i}].${key}`);
    rows(a.preconditions).forEach((p, j) =>
      scan(p.expression, `actions[${i}].preconditions[${j}].expression`),
    );
  });
  rows(model.policies).forEach((p, i) => scan(p.condition, `policies[${i}].condition`));
}

function attribute(diagnostics: OntologyDiagnostic[], sources: ParsedSource[], merged: Json) {
  type Origin = { kind: 'ontology-file'; id: string; localPath: string };
  const origins = new Map<string, Origin[]>(),
    offsets = new Map<string, number>();
  const root = sources.find((s) => !s.group);
  for (const source of sources) {
    const body = source.definition;
    if (!body) continue;
    for (const field of mergedFields) {
      if (!Array.isArray(body[field])) continue;
      const offset = offsets.get(field) ?? 0;
      (body[field] as unknown[]).forEach((entry, i) => {
        const origin: Origin = {
          kind: 'ontology-file',
          id: source.fileId,
          localPath: `${field}[${i}]`,
        };
        origins.set(`${field}[${offset + i}]`, [origin]);
        if (record(entry) && present(entry.id)) {
          const key = `${field}.${entry.id}`;
          origins.set(key, [...(origins.get(key) ?? []), origin]);
        }
      });
      offsets.set(field, offset + (body[field] as unknown[]).length);
    }
    for (const [category, entries] of Object.entries(obj(body.provenance)))
      for (const id of Object.keys(obj(entries))) {
        const key = `provenance.${category}.${id}`;
        origins.set(key, [
          ...(origins.get(key) ?? []),
          { kind: 'ontology-file', id: source.fileId, localPath: key },
        ]);
      }
  }
  for (const d of diagnostics) {
    const path = d.path.replace(/^\$\./, '');
    const prefix = [...origins.keys()]
      .filter((key) => path === key || path.startsWith(key + '.') || path.startsWith(key + '['))
      .sort((a, b) => b.length - a.length)[0];
    const owners = prefix ? (origins.get(prefix) ?? []) : [];
    if (owners.length === 1) {
      d.fileId = owners[0]!.id;
      d.localPath = owners[0]!.localPath + path.slice(prefix!.length);
    } else if (owners.length > 1) d.related = [...(d.related ?? []), ...owners];
    else if (root) {
      d.fileId = root.fileId;
      d.localPath = d.path;
    }
    if (d.code === 'ONT-SEM-001') {
      const match = /^([^.[\]]+)\[(\d+)\]/.exec(path);
      if (match) {
        const row = rows(merged[match[1]!])[Number(match[2])];
        const duplicates = origins.get(`${match[1]}.${text(row?.id)}`);
        if (duplicates && duplicates.length > 1) d.related = [...(d.related ?? []), ...duplicates];
      }
    }
  }
}
