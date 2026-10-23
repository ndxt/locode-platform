// The existing hash dependency has no published typings in this workspace.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./crypto-js.d.ts" />
import type { OntologyDiagnostic, OntologyValidationSource } from './validation';
import MD5 from 'crypto-js/md5';
import ontologySchema from './ontology-schema-v1.json';

/** A projection of the existing, authorized workspace index; never a second manifest. */
export interface OntologyArtifactFile {
  fileId: string;
  fileType: string;
  name: string;
  remoteModuleId?: string | undefined;
  remoteId?: string | undefined;
  runtimeId?: string | undefined;
  syncStatus?: string | undefined;
  remoteContentRevision?: string | undefined;
  localRevision?: number | undefined;
  contentCached?: boolean | undefined;
}

export interface OntologyArtifactValidationOptions {
  files: readonly OntologyArtifactFile[];
  /** Use the host's existing read-through VFS, including its cache and revision checks. */
  readFile(fileId: string): Promise<unknown>;
  locale?: 'zh-CN' | 'en-US' | undefined;
}

export interface OntologyArtifactValidationResult {
  diagnostics: OntologyDiagnostic[];
  checkedFileIds: string[];
}

type Json = Record<string, unknown>;
const record = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** Opaque resource and element identities must not be normalized into another identity. */
const identity = (value: unknown) => (typeof value === 'string' && value.trim() ? value : '');
const rows = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(record) : []);
const indexedRows = (value: unknown): [number, Json][] =>
  Array.isArray(value)
    ? value.flatMap((item, index) => (record(item) ? [[index, item] as [number, Json]] : []))
    : [];
const parse = (value: unknown): unknown => {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return undefined;
  }
};

/** Requirement identity prefers explicit anchors and otherwise matches an unambiguous heading. */
export function requirementSectionBody(markdown: string, sectionId: string): string | undefined {
  const headings = [...markdown.matchAll(/^(#{1,6})\s+(.+?)\s*$/gm)];
  const anchor = /<!--\s*@req:([A-Za-z0-9._-]+)\s*-->/g;
  const anchored = [...markdown.matchAll(anchor)].filter((match) => match[1] === sectionId);
  if (anchored.length > 1) return undefined;
  let heading: RegExpMatchArray | undefined;
  if (anchored.length) {
    const position = anchored[0]!.index!;
    // An anchor on a heading line belongs to that heading; a standalone anchor
    // immediately before it belongs to the following heading.
    heading = headings.find(
      (item) => position >= item.index! && position < item.index! + item[0].length,
    );
    heading ??= headings.find((item) => item.index! > position);
  } else {
    const matches = headings.filter((item) => item[2]!.replace(anchor, '').trim() === sectionId);
    if (matches.length !== 1) return undefined;
    heading = matches[0];
  }
  if (!heading) return undefined;
  const start = heading.index! + heading[0].length;
  const next = headings.find((item) => item.index! > heading!.index!);
  return markdown.slice(start, next?.index ?? markdown.length);
}

export function normalizeRequirementSection(body: string): string {
  return body
    .replace(/<!--\s*@req:[A-Za-z0-9._-]+\s*-->/g, ' ')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Gateway debug `params` are values, not contracts; authoritative contracts live in extProps. */
function apiParameters(document: Json): Json[] | undefined {
  if (!record(document.extProps)) return undefined;
  const ext = document.extProps;
  const result: Json[] = [];
  if (Array.isArray(ext.params))
    for (const parameter of rows(ext.params)) {
      if (text(parameter.paramName))
        result.push({
          ...parameter,
          id: text(parameter.paramName),
          in: parameter.paramIn ?? 'query',
        });
      else
        for (const [name, spec] of Object.entries(parameter))
          if (record(spec)) result.push({ ...spec, id: name, in: spec.paramIn ?? 'query' });
    }
  const schema =
    record(ext.requestBody) && record(ext.requestBody.schema) ? ext.requestBody.schema : undefined;
  if (record(schema?.properties))
    for (const [name, spec] of Object.entries(schema.properties))
      if (record(spec))
        result.push({
          ...spec,
          id: name,
          in: 'body',
          required: Array.isArray(schema.required) && schema.required.includes(name),
          defaultValue: spec.default,
        });
  return Array.isArray(ext.params) || schema
    ? result.filter((parameter) => text(parameter.in).toLowerCase() !== 'header')
    : undefined;
}

function compatibleType(action: string, api: string): boolean {
  if (!action || !api) return true;
  switch (api.toLowerCase()) {
    case 'number':
      return ['integer', 'number', 'money'].includes(action);
    case 'integer':
      return action === 'integer';
    case 'boolean':
      return action === 'boolean';
    case 'array':
    case 'object':
      return action === 'json';
    case 'string':
      return ['string', 'text', 'date', 'datetime', 'enum', 'money', 'objectKey', 'json'].includes(
        action,
      );
    default:
      return true;
  }
}

/** Explicit, on-demand facts only. It neither mutates sources nor owns a cache/network client. */
export async function validateOntologyArtifacts(
  sources: readonly OntologyValidationSource[],
  options: OntologyArtifactValidationOptions,
): Promise<OntologyArtifactValidationResult> {
  const diagnostics: OntologyDiagnostic[] = [];
  const checked = new Set<string>();
  const en = options.locale === 'en-US';
  for (const source of sources) {
    const definition = parse(source.definition);
    if (!record(definition)) continue;
    const add = (path: string, code: string, zh: string, english: string) => {
      diagnostics.push({
        severity: 'warning',
        code,
        path,
        localPath: path,
        fileId: source.fileId,
        message: en ? english : zh,
        source: { type: 'workspace-artifact', group: source.group, verification: 'unverified' },
      });
    };
    const unavailable = (path: string, id: string, reason: string, english: string) =>
      add(
        path,
        'ONT-REF-201',
        `关联“${id}”待核实：${reason}。原始关联已保留；这不表示工件不存在。`,
        `Association “${id}” is unverified: ${english}. The original association is preserved; this does not establish that the artifact is missing.`,
      );
    const resolve = async (id: string, types: string[], path: string) => {
      const matches = options.files.filter(
        (file) => types.includes(file.fileType) && (file.runtimeId === id || file.remoteId === id),
      );
      if (matches.length !== 1) {
        unavailable(
          path,
          id,
          matches.length ? '当前工作区资源身份不唯一' : '当前工作区中没有可确认的资源身份',
          matches.length
            ? 'the workspace identity is ambiguous'
            : 'no confirmed resource identity is available in the current workspace',
        );
        return undefined;
      }
      const file = matches[0]!;
      if (['conflict', 'error', 'recovery', 'pending', 'syncing'].includes(file.syncStatus ?? '')) {
        unavailable(
          path,
          id,
          '资源存在未同步修改或冲突，尚不能作为已核实的保存版本',
          'the resource has unsynchronized changes or a conflict and cannot establish a verified saved version',
        );
        return undefined;
      }
      try {
        const content = await options.readFile(file.fileId);
        checked.add(file.fileId);
        return { file, content, document: parse(content) };
      } catch {
        unavailable(
          path,
          id,
          '资源正文当前不可读、尚未加载或同步状态已变化',
          'the resource body cannot currently be read, has not been loaded, or changed during synchronization',
        );
        return undefined;
      }
    };
    const api = async (id: string, path: string, binding?: Json, action?: Json) => {
      if (!id) return;
      const value = await resolve(id, ['api'], path);
      if (!value) return;
      if (!record(value.document) || !Array.isArray(value.document.nodes)) {
        unavailable(
          path,
          id,
          '当前正文不能识别为接口设计文档',
          'the current body is not a recognized API design document',
        );
        return;
      }
      const nodeId = identity(binding?.nodeId);
      if (nodeId && !rows(value.document.nodes).some((node) => node.id === nodeId))
        add(
          `${path}.nodeId`,
          'ONT-IMPL-408',
          `接口“${id}”的当前保存设计中没有节点“${nodeId}”，请核对；原始关联已保留。`,
          `Node “${nodeId}” is not present in the current saved design of API “${id}”; review the preserved association.`,
        );
      if (!nodeId && action) {
        const parameters = apiParameters(value.document);
        if (parameters === undefined)
          unavailable(
            path,
            id,
            '接口保存设计未提供可核对的参数契约；目前只确认了接口身份，参数关联待核实',
            'the saved API design provides no comparable parameter contract; only the API identity is confirmed and its parameter association remains unverified',
          );
        const declared = rows(action.parameters);
        for (const parameter of parameters ?? []) {
          const name = text(parameter.id);
          if (
            parameter.required === true &&
            parameter.defaultValue == null &&
            name &&
            !declared.some((item) => text(item.id).toLowerCase() === name.toLowerCase())
          )
            add(
              path,
              'ONT-IMPL-401',
              `动作参数未声明接口“${id}”要求的必填参数“${name}”，请核对需求与接口契约。`,
              `The action does not declare required parameter “${name}” of API “${id}”; review the requirement and API contract.`,
            );
        }
        if (parameters)
          for (const parameter of declared) {
            const name = text(parameter.id);
            const contract = parameters.find(
              (item) => text(item.id).toLowerCase() === name.toLowerCase(),
            );
            if (!contract)
              add(
                path,
                'ONT-IMPL-401',
                `动作参数“${name}”未在接口“${id}”的当前保存契约中声明，请核对。`,
                `Action parameter “${name}” is not declared by the current saved contract of API “${id}”; review it.`,
              );
            else if (!compatibleType(text(parameter.type), text(contract.type)))
              add(
                path,
                'ONT-IMPL-401',
                `参数“${name}”的类型不一致：本体为“${text(parameter.type)}”，接口为“${text(contract.type)}”，请核对。`,
                `Parameter “${name}” has different types: ontology “${text(parameter.type)}”, API “${text(contract.type)}”; review it.`,
              );
          }
      }
      if (text(binding?.version))
        unavailable(
          `${path}.version`,
          id,
          '工作区提供的是保存设计，未提供此关联要求的正式发布版本证据',
          'the workspace provides a saved design, not evidence of the referenced published version',
        );
    };
    const flow = async (id: string, path: string, binding?: Json) => {
      if (!id) return;
      const value = await resolve(id, ['flow'], path);
      if (!value) return;
      if (!record(value.document) || !Array.isArray(value.document.nodes)) {
        unavailable(
          path,
          id,
          '当前正文不能识别为流程设计文档',
          'the current body is not a recognized workflow design document',
        );
        return;
      }
      if (text(binding?.version))
        add(
          `${path}.version`,
          'ONT-IMPL-406',
          `流程“${id}”的指定正式版本“${text(binding?.version)}”待核实；当前工作区草稿不能证明正式版本存在或不存在。`,
          `Published workflow version “${text(binding?.version)}” of “${id}” is unverified; the current workspace draft cannot establish whether that published version exists.`,
        );
      for (const node of rows(value.document.nodes)) {
        const subFlowCode = record(node.properties) ? identity(node.properties.subFlowCode) : '';
        if (
          subFlowCode &&
          !options.files.some(
            (file) =>
              file.fileType === 'flow' &&
              (file.remoteId === subFlowCode || file.runtimeId === subFlowCode),
          )
        )
          unavailable(
            path,
            subFlowCode,
            '流程引用的子流程尚不能在当前工作区中确认',
            'a referenced sub-workflow cannot be confirmed in the current workspace',
          );
      }
    };
    for (const [index, action] of indexedRows(definition.actions)) {
      const binding = record(action.implementation) ? action.implementation : undefined;
      const path = `$.actions[${index}].implementation`;
      if (binding?.kind === 'dde-api') await api(identity(binding.optApiId), path, binding, action);
      if (binding?.kind === 'workflow') {
        await flow(identity(binding.flowCode), path, binding);
        await api(identity(binding.startApiId), `${path}.startApiId`);
      }
    }
    for (const [index, projection] of indexedRows(definition.projections)) {
      const path = `$.projections[${index}]`;
      if (text(projection.pageId))
        await resolve(
          identity(projection.pageId),
          ['page', 'mobile', 'react-page'],
          `${path}.pageId`,
        );
      await api(identity(projection.optApiId), `${path}.optApiId`);
      await flow(identity(projection.flowCode), `${path}.flowCode`);
    }
    for (const [index, fn] of indexedRows(definition.functions)) {
      if (record(fn.implementation) && fn.implementation.kind === 'dde-api')
        await api(identity(fn.implementation.optApiId), `$.functions[${index}].implementation`);
    }
    // Database metadata is not guaranteed to be a workspace design file. Do not
    // equate absence from the visible file list with a deleted table or column.
    const checkSource = async (binding: Json, path: string): Promise<void> => {
      if (['table', 'column', 'relation'].includes(identity(binding.kind))) {
        unavailable(
          path,
          identity(binding.tableId) || identity(binding.relationId),
          '此数据元信息未包含在可确认的工作区工件清单中，需要通过已有数据库资源上下文核对',
          'this database metadata is not established by the workspace artifact index; verify it through the existing database resource context',
        );
      }
      if (binding.kind === 'dde-api') await api(identity(binding.optApiId), path, binding);
      if (binding.kind === 'workflow') await flow(identity(binding.flowCode), path, binding);
      if (binding.kind === 'page' && identity(binding.pageId)) {
        const value = await resolve(
          identity(binding.pageId),
          ['page', 'mobile', 'react-page'],
          path,
        );
        if (value && text(binding.version))
          unavailable(
            `${path}.version`,
            identity(binding.pageId),
            '当前工作区只确认了可读的保存设计，未提供可比对此关联版本或内容 hash 的证据',
            'the workspace confirms a readable saved design but provides no comparable evidence for the associated version or content hash',
          );
      }
    };
    // Follow only canonical properties/items and the sourceBinding reference. Extensions,
    // examples and arbitrary nested `source` keys are preserved clues, never resource reads.
    const scanSources = async (value: unknown, shape: Json, path: string): Promise<void> => {
      if (shape.$ref === '#/$defs/sourceBinding') {
        if (record(value)) await checkSource(value, path);
        return;
      }
      if (typeof shape.$ref === 'string' && shape.$ref.startsWith('#/$defs/'))
        shape = (ontologySchema.$defs as Record<string, Json>)[shape.$ref.slice(8)] ?? {};
      if (Array.isArray(value) && record(shape.items)) {
        for (const [index, item] of value.entries())
          await scanSources(item, shape.items, `${path}[${index}]`);
      } else if (record(value) && record(shape.properties)) {
        for (const [key, child] of Object.entries(shape.properties)) {
          if (Object.hasOwn(value, key) && record(child))
            await scanSources(value[key], child, `${path}.${key}`);
        }
      }
    };
    await scanSources(definition, ontologySchema, '$');
    if (record(definition.provenance))
      for (const category of Object.keys(ontologySchema.$defs.provenanceSet.properties)) {
        const entries = definition.provenance[category];
        if (!record(entries)) continue;
        for (const [elementId, entry] of Object.entries(entries)) {
          if (!record(entry) || !record(entry.requirementRef)) continue;
          const binding = entry.requirementRef;
          const id = identity(binding.docId);
          const sectionId = identity(binding.sectionId);
          if (!id) continue;
          const path = `$.provenance.${category}[${JSON.stringify(elementId)}].requirementRef`;
          const value = await resolve(id, ['md', 'document'], path);
          if (!value) continue;
          const markdown =
            typeof value.content === 'string'
              ? value.content
              : record(value.content)
                ? typeof value.content.markdown === 'string'
                  ? value.content.markdown
                  : typeof value.content.content === 'string'
                    ? value.content.content
                    : ''
                : '';
          if (!markdown) {
            unavailable(
              path,
              id,
              '需求文档正文不是可定位章节的 Markdown',
              'the requirement document is not readable Markdown with section identities',
            );
            continue;
          }
          const body = requirementSectionBody(markdown, sectionId);
          if (body === undefined) {
            add(
              path,
              'ONT-BIND-121',
              `需求章节“${sectionId}”无法唯一定位，请复核锚点或标题；原始关联已保留。`,
              `Requirement section “${sectionId}” cannot be uniquely located; review its anchor or heading. The original association is preserved.`,
            );
          } else if (text(binding.hash)) {
            if (!/^[a-f0-9]{32}$/i.test(text(binding.hash)))
              unavailable(
                `${path}.hash`,
                id,
                '需求关联的 hash 不是可比对的 MD5 章节摘要，不能据此判断正文是否变化',
                'the requirement association hash is not a comparable MD5 section digest and cannot establish whether the text changed',
              );
            else if (
              MD5(normalizeRequirementSection(body)).toString().toLowerCase() !==
              text(binding.hash).toLowerCase()
            )
              add(
                path,
                'ONT-BIND-120',
                `需求章节“${sectionId}”的正文已变化，请复核；原始关联已保留。`,
                `The text of requirement section “${sectionId}” changed; review the preserved association.`,
              );
          } else {
            unavailable(
              `${path}.hash`,
              id,
              '需求章节已定位，但关联未提供基线 hash；可保留为需求追踪线索，章节变更状态待核实',
              'the requirement section was located but its association provides no baseline hash; retain the tracking clue while section freshness remains unverified',
            );
          }
        }
      }
  }
  return { diagnostics, checkedFileIds: [...checked] };
}
