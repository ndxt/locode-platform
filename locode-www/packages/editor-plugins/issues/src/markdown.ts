import { issueText } from './i18n';
import {
  getPluginStorageAccess,
  type PluginContext,
  type PluginFileOption,
} from '@shenbi/editor-plugin-api';
import { getVditorPreviewUrl, type VditorUploadFile } from '@shenbi/vditor-tools';

export type IssueResourceType = 'page' | 'api';

export interface IssueResourceReference {
  type: IssueResourceType;
  fileId: string;
  originalLabel: string;
  currentLabel?: string | undefined;
  filePath?: string | undefined;
  missing: boolean;
}

const RESOURCE_LINK_RE =
  /\[(@(?:页面|接口)\s+([^\]]+))\]\(#locode-resource\/(page|api)\/([^\s)]+)\)/g;
const FILE_LINK_RE = /(!\[[^\]]*\]\()#locode-file\/([^\s)]+)(\))/g;

export function createResourceMarker(
  type: IssueResourceType,
  fileId: string,
  label: string,
): string {
  return `[@${type === 'page' ? '页面' : '接口'} ${label}](#locode-resource/${type}/${fileId})`;
}

export function createImageMarker(fileId: string, alt = '截图'): string {
  return `![${alt}](#locode-file/${fileId})`;
}

export function parseResourceReferences(markdown: string): IssueResourceReference[] {
  const references: IssueResourceReference[] = [];
  for (const match of markdown.matchAll(RESOURCE_LINK_RE)) {
    references.push({
      type: match[3] as IssueResourceType,
      fileId: decodeURIComponent(match[4] ?? ''),
      originalLabel: match[2] ?? '',
      missing: false,
    });
  }
  return references;
}

function allResourceOptions(context: PluginContext): PluginFileOption[] {
  const filesystem = getPluginStorageAccess(context).filesystem;
  return [
    ...(filesystem?.queryFileOptions?.('page') ?? []),
    ...(filesystem?.queryFileOptions?.('api') ?? []),
  ];
}

export function resolveResourceReferences(
  markdown: string,
  context: PluginContext,
): IssueResourceReference[] {
  const options = allResourceOptions(context);
  return parseResourceReferences(markdown).map((reference) => {
    const option = options.find(
      (item) =>
        item.rawValue === reference.fileId &&
        (item.fileType === reference.type ||
          (reference.type === 'api' && item.category === 'gateway')),
    );
    return {
      ...reference,
      currentLabel: option?.fileName ?? option?.label,
      filePath: option?.filePath,
      missing: !option,
    };
  });
}

export function materializeIssueMarkdown(markdown: string, context: PluginContext): string {
  const references = resolveResourceReferences(markdown, context);
  let index = 0;
  return markdown
    .replace(RESOURCE_LINK_RE, (_full, _label, originalName, type, fileId) => {
      const reference = references[index++];
      const prefix = type === 'page' ? '页面' : '接口';
      const name = reference?.currentLabel ?? originalName;
      const suffix = reference?.missing ? '（资源已不存在）' : '';
      return `[@${prefix} ${name}${suffix}](#locode-resource/${type}/${fileId})`;
    })
    .replace(
      FILE_LINK_RE,
      (_full, start, fileId, end) =>
        `${start}${getVditorPreviewUrl({ fileId } as VditorUploadFile)}${end}`,
    );
}

export function canonicalizeIssueMarkdown(markdown: string): string {
  return markdown.replace(
    /(!\[[^\]]*\]\()[^\s)]*\/file\/download\/preview\/([^\s)?]+)(?:\?[^\s)]*)?(\))/g,
    (_full, start, fileId, end) => `${start}#locode-file/${decodeURIComponent(fileId)}${end}`,
  );
}

export function escapeHintHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    };
    return entities[character] ?? character;
  });
}

export function createResourceHint(context: PluginContext, currentFileId?: string) {
  return async (keyword: string) => {
    const filesystem = getPluginStorageAccess(context).filesystem;
    const normalized = keyword.trim().toLowerCase();
    const candidates = [
      ...(filesystem?.queryFileOptions?.('page') ?? []).map((item) => ({
        ...item,
        resourceType: 'page' as const,
      })),
      ...(filesystem?.queryFileOptions?.('api') ?? []).map((item) => ({
        ...item,
        resourceType: 'api' as const,
      })),
    ]
      .filter((item) => {
        if (!normalized) return true;
        return `${item.label} ${item.filePath ?? ''}`.toLowerCase().includes(normalized);
      })
      .sort(
        (left, right) =>
          Number(right.rawValue === currentFileId) - Number(left.rawValue === currentFileId),
      )
      .slice(0, 30);

    return candidates.map((item) => ({
      html: `<span class="issues-resource-hint__type">${escapeHintHtml(issueText(item.resourceType === 'page' ? 'resource.page' : 'resource.api'))}</span><span>${escapeHintHtml(item.label)}</span><small>${escapeHintHtml(item.filePath ?? '')}</small>`,
      value: createResourceMarker(item.resourceType, item.rawValue, item.label),
    }));
  };
}
