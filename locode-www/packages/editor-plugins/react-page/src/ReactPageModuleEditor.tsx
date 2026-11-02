import { i18n, useCurrentLocale } from '@shenbi/i18n';
import './i18n';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MonacoContent } from '@shenbi/monaco-tools';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { setupReactPageMonaco } from './react-page-monaco';

function resolveModuleSource(content: CanvasRendererRenderContext['content']): string {
  return typeof content === 'string' ? content : 'export {};\n';
}

export function ReactPageModuleEditor({
  file,
  content,
  surface,
  document,
}: CanvasRendererRenderContext) {
  useCurrentLocale();
  const fileKey = file.id ?? file.path ?? file.name ?? 'react-page-module';
  const monacoModelUri = useMemo(
    () => `file:///locode/react-pages/${encodeURIComponent(fileKey)}.tsx`,
    [fileKey],
  );
  const externalSource = useMemo(() => resolveModuleSource(content), [content]);
  const [source, setSource] = useState(externalSource);
  const sourceRef = useRef(source);
  const previousFileKeyRef = useRef(fileKey);
  const lastExternalSourceRef = useRef(externalSource);

  useLayoutEffect(() => {
    setupReactPageMonaco();
  }, []);

  useEffect(() => {
    if (previousFileKeyRef.current !== fileKey) {
      previousFileKeyRef.current = fileKey;
      lastExternalSourceRef.current = externalSource;
      sourceRef.current = externalSource;
      setSource(externalSource);
      return;
    }
    if (lastExternalSourceRef.current !== externalSource) {
      lastExternalSourceRef.current = externalSource;
      sourceRef.current = externalSource;
      setSource(externalSource);
    }
  }, [externalSource, fileKey]);

  useEffect(() => {
    document?.reportUndoRedoState({ canUndo: false, canRedo: false });
  }, [document]);

  const handleChange = useCallback(
    (nextSource: string) => {
      if (nextSource === sourceRef.current) return;
      sourceRef.current = nextSource;
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      document?.markDirty(true);
    },
    [document],
  );

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col bg-bg-editor text-text-primary">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide bg-bg-panel px-3">
        <span className="text-xs font-medium text-text-primary">
          {file.name ?? i18n.t('module.name', { ns: 'pluginReactPage' })}
        </span>
        <span className="text-[11px] text-cyan-500">
          {i18n.t('module.type', { ns: 'pluginReactPage' })}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <MonacoContent
          key={monacoModelUri}
          value={source}
          language="typescript"
          modelUri={monacoModelUri}
          height="100%"
          fontSize={13}
          wordWrap="off"
          readOnly={surface.readOnly}
          onChange={handleChange}
        />
      </div>
    </section>
  );
}
