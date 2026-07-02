import {
  collectFigmaAssetTargets,
  parseFigmaUrl,
  type FigmaAssetManifest,
  type FigmaImportAsset,
  type FigmaImportMode,
} from '@shenbi/figma-importer';

interface FigmaUrlImportOptions {
  url: string;
  token: string;
  mode: FigmaImportMode;
  fetchImpl?: typeof fetch | undefined;
}

export interface FigmaUrlImportSource {
  figma: unknown;
  assets: FigmaAssetManifest;
}

interface FigmaApiRequestOptions {
  token: string;
  fetchImpl: typeof fetch;
  query?: Record<string, string | undefined> | undefined;
}

export class FigmaUrlImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FigmaUrlImportError';
  }
}

export async function fetchFigmaUrlImportSource({
  url,
  token,
  mode,
  fetchImpl = globalThis.fetch,
}: FigmaUrlImportOptions): Promise<FigmaUrlImportSource> {
  if (typeof fetchImpl !== 'function') {
    throw new FigmaUrlImportError('当前浏览器不支持直接请求 Figma API。');
  }
  const normalizedToken = token.trim();
  if (!normalizedToken) {
    throw new FigmaUrlImportError('请输入具备 file_content:read 权限的 Figma PAT。');
  }

  const reference = parseFigmaUrl(url);
  const nodeId =
    reference.nodeId ??
    (await discoverDefaultNodeId(reference.fileKey, normalizedToken, fetchImpl));
  const figma = await fetchFigmaNode(reference.fileKey, nodeId, normalizedToken, fetchImpl);
  const assetTargets = collectFigmaAssetTargets(figma, mode);
  const assets: FigmaAssetManifest = {
    byNodeId: await fetchRenderedNodeAssets(
      reference.fileKey,
      normalizedToken,
      assetTargets.nodeIds,
      fetchImpl,
    ),
    byImageRef: await fetchImageFillAssets(
      reference.fileKey,
      normalizedToken,
      assetTargets.imageRefs,
      fetchImpl,
    ),
  };

  return { figma, assets };
}

async function discoverDefaultNodeId(
  fileKey: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const file = await fetchFigmaJson(`files/${encodeURIComponent(fileKey)}`, {
    token,
    fetchImpl,
    query: { depth: '2', geometry: 'paths' },
  });
  const nodeId = findFirstImportableNodeId(file);
  if (!nodeId) {
    throw new FigmaUrlImportError('没有找到可导入的 Figma Frame 或节点。');
  }
  return nodeId;
}

async function fetchFigmaNode(
  fileKey: string,
  nodeId: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  return await fetchFigmaJson(`files/${encodeURIComponent(fileKey)}/nodes`, {
    token,
    fetchImpl,
    query: { ids: nodeId, geometry: 'paths' },
  });
}

async function fetchRenderedNodeAssets(
  fileKey: string,
  token: string,
  nodeIds: string[],
  fetchImpl: typeof fetch,
): Promise<Record<string, FigmaImportAsset> | undefined> {
  if (nodeIds.length === 0) {
    return undefined;
  }
  const response = await fetchFigmaJson(`images/${encodeURIComponent(fileKey)}`, {
    token,
    fetchImpl,
    query: {
      ids: nodeIds.join(','),
      format: 'svg',
      svg_include_node_id: 'true',
      svg_outline_text: 'true',
    },
  });
  const images = readStringRecord(response, ['images']);
  const entries = await Promise.all(
    nodeIds.map(async (nodeId) => {
      const assetUrl = images?.[nodeId];
      if (!assetUrl) {
        return undefined;
      }
      const downloaded = await downloadFigmaAsset(assetUrl, fetchImpl);
      return [
        nodeId,
        {
          kind: 'node',
          nodeId,
          path: `assets/${safeAssetName(nodeId)}.svg`,
          mimeType: downloaded.mimeType || 'image/svg+xml',
          bytes: downloaded.bytes,
        },
      ] as const;
    }),
  );
  return Object.fromEntries(entries.filter(Boolean) as Array<readonly [string, FigmaImportAsset]>);
}

async function fetchImageFillAssets(
  fileKey: string,
  token: string,
  imageRefs: string[],
  fetchImpl: typeof fetch,
): Promise<Record<string, FigmaImportAsset> | undefined> {
  if (imageRefs.length === 0) {
    return undefined;
  }
  const response = await fetchFigmaJson(`files/${encodeURIComponent(fileKey)}/images`, {
    token,
    fetchImpl,
  });
  const images =
    readStringRecord(response, ['meta', 'images']) ?? readStringRecord(response, ['images']);
  const entries = await Promise.all(
    imageRefs.map(async (imageRef) => {
      const assetUrl = images?.[imageRef];
      if (!assetUrl) {
        return undefined;
      }
      const downloaded = await downloadFigmaAsset(assetUrl, fetchImpl);
      return [
        imageRef,
        {
          kind: 'imageFill',
          imageRef,
          path: `assets/${safeAssetName(imageRef)}${extensionForMime(downloaded.mimeType)}`,
          mimeType: downloaded.mimeType,
          bytes: downloaded.bytes,
        },
      ] as const;
    }),
  );
  return Object.fromEntries(entries.filter(Boolean) as Array<readonly [string, FigmaImportAsset]>);
}

async function fetchFigmaJson(path: string, options: FigmaApiRequestOptions): Promise<unknown> {
  const url = new URL(`https://api.figma.com/v1/${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  const response = await options.fetchImpl(url.toString(), {
    headers: {
      'X-Figma-Token': options.token,
    },
  });
  if (!response.ok) {
    throw new FigmaUrlImportError(buildFigmaApiErrorMessage(response));
  }
  return (await response.json()) as unknown;
}

function buildFigmaApiErrorMessage(response: Response): string {
  if (response.status === 401 || response.status === 403) {
    return 'Figma token 无效、已过期，或没有目标文件权限。';
  }
  if (response.status === 404) {
    return 'Figma 文件或节点不存在。';
  }
  if (response.status === 429) {
    const retryAfter = response.headers.get('Retry-After');
    return retryAfter
      ? `Figma API 请求过于频繁，请在 ${retryAfter} 秒后重试。`
      : 'Figma API 请求过于频繁，请稍后重试。';
  }
  return `Figma API 请求失败，HTTP ${response.status}。`;
}

async function downloadFigmaAsset(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ bytes: Uint8Array; mimeType?: string | undefined }> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new FigmaUrlImportError(`Figma 资源下载失败，HTTP ${response.status}。`);
  }
  const mimeType = response.headers.get('Content-Type')?.split(';')[0]?.trim() || undefined;
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    ...(mimeType ? { mimeType } : {}),
  };
}

function findFirstImportableNodeId(input: unknown): string | undefined {
  const document = isRecord(input) && isRecord(input.document) ? input.document : undefined;
  const pages = Array.isArray(document?.children) ? document.children : [];
  for (const page of pages) {
    if (!isRecord(page) || !Array.isArray(page.children)) {
      continue;
    }
    for (const child of page.children) {
      if (!isRecord(child)) {
        continue;
      }
      const id = typeof child.id === 'string' ? child.id : '';
      const type = typeof child.type === 'string' ? child.type : '';
      if (id && ['COMPONENT', 'FRAME', 'GROUP', 'INSTANCE', 'SECTION'].includes(type)) {
        return id;
      }
    }
  }
  return undefined;
}

function readStringRecord(
  input: unknown,
  path: string[],
): Record<string, string | undefined> | undefined {
  let current: unknown = input;
  for (const key of path) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[key];
  }
  if (!isRecord(current)) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(current).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '',
    ),
  );
}

function extensionForMime(mimeType: string | undefined): string {
  if (mimeType === 'image/jpeg') {
    return '.jpg';
  }
  if (mimeType === 'image/svg+xml') {
    return '.svg';
  }
  if (mimeType === 'image/webp') {
    return '.webp';
  }
  return '.png';
}

function safeAssetName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'figma-asset';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
