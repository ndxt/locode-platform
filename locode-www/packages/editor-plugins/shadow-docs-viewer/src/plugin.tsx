import React from 'react';
import {
  defineEditorPlugin,
  type CanvasRendererMatchContext,
  type FileContributionContext,
} from '@shenbi/editor-plugin-api';

export type ShadowDocKind = 'page' | 'api' | 'model';

const SHADOW_DOC_META: Record<
  ShadowDocKind,
  { badge: string; title: string; description: string }
> = {
  page: {
    badge: 'Page',
    title: '页面 Shadow Docs',
    description:
      '这是页面 shadow docs，目前没有专用可视化编辑器，可先查看 JSON 内容或在对应编辑器中继续调整。',
  },
  api: {
    badge: 'API',
    title: '接口 Shadow Docs',
    description:
      '这是接口 shadow docs，目前没有专用可视化编辑器，可先查看 JSON 内容或在对应编辑器中继续调整。',
  },
  model: {
    badge: 'Model',
    title: '数据模型 Shadow Docs',
    description:
      '这是数据模型 shadow docs，目前没有专用可视化编辑器，可先查看 JSON 内容或在对应编辑器中继续调整。',
  },
};

function getFileLookupCandidates(file: FileContributionContext): string[] {
  return [file.path, file.name].filter((value): value is string => Boolean(value));
}

export function resolveShadowDocKind(file: FileContributionContext): ShadowDocKind | null {
  const candidates = getFileLookupCandidates(file);
  if (candidates.some((value) => value.endsWith('.page.json.txt'))) {
    return 'page';
  }
  if (candidates.some((value) => value.endsWith('.api.json.txt'))) {
    return 'api';
  }
  if (candidates.some((value) => value.endsWith('.model.json.txt'))) {
    return 'model';
  }
  return null;
}

export function isShadowDocMatch(context: CanvasRendererMatchContext): boolean {
  return context.file.type === 'db' && resolveShadowDocKind(context.file) !== null;
}

function formatPreviewContent(content: object | string | undefined): string {
  if (content === undefined) {
    return '// 暂无可预览内容';
  }
  if (typeof content === 'string') {
    return content;
  }
  try {
    return JSON.stringify(content, null, 2);
  } catch {
    return '// 无法格式化当前内容';
  }
}

function getDisplayFileName(file: FileContributionContext): string {
  if (file.name) {
    return file.name;
  }
  if (file.path) {
    const segments = file.path.split(/[\\/]/);
    return segments[segments.length - 1] || file.path;
  }
  return 'shadow-docs.json.txt';
}

function ShadowDocsViewer({
  kind,
  fileName,
  preview,
}: {
  kind: ShadowDocKind;
  fileName: string;
  preview: string;
}) {
  const meta = SHADOW_DOC_META[kind];

  return (
    <div
      style={{
        display: 'flex',
        height: '100%',
        flexDirection: 'column',
        background: '#f7f9fc',
        color: '#1f2a44',
      }}
    >
      <div
        style={{
          padding: '24px 28px 16px',
          borderBottom: '1px solid #d8e1f0',
          background:
            'linear-gradient(180deg, rgba(241,246,255,0.98) 0%, rgba(247,249,252,0.98) 100%)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: '#0b63ce',
              background: '#e6f1ff',
              border: '1px solid #b9d6ff',
            }}
          >
            {meta.badge}
          </span>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{meta.title}</div>
        </div>
        <div style={{ fontSize: 13, color: '#58708f', marginBottom: 8 }}>{fileName}</div>
        <div style={{ fontSize: 14, lineHeight: 1.7, maxWidth: 920 }}>{meta.description}</div>
      </div>

      <div style={{ padding: '20px 28px 28px', minHeight: 0, flex: 1 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: '#3a4b67',
            textTransform: 'uppercase',
          }}
        >
          JSON Preview
        </div>
        <pre
          style={{
            margin: 0,
            height: '100%',
            minHeight: 280,
            overflow: 'auto',
            borderRadius: 14,
            border: '1px solid #d8e1f0',
            background: '#ffffff',
            padding: 18,
            fontSize: 13,
            lineHeight: 1.65,
            fontFamily:
              '"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {preview}
        </pre>
      </div>
    </div>
  );
}

export function createShadowDocsViewerPlugin() {
  return defineEditorPlugin({
    id: 'shenbi.plugin.shadow-docs-viewer',
    name: 'Shadow Docs 查看器',
    contributes: {
      canvasRenderers: [
        {
          id: 'shadow-docs-viewer',
          order: 10,
          fileTypes: ['db'],
          matches: isShadowDocMatch,
          render: (context) => {
            const kind = resolveShadowDocKind(context.file);
            if (!kind) {
              return null;
            }
            return (
              <ShadowDocsViewer
                kind={kind}
                fileName={getDisplayFileName(context.file)}
                preview={formatPreviewContent(context.content)}
              />
            );
          },
        },
      ],
    },
  });
}
