import { useCurrentLocale } from '@shenbi/i18n';
import { useEffect, useMemo, useRef } from 'react';
import { monaco, setupMonacoWorkers } from './monaco-environment';
import type { MonacoDiffContentProps } from './types';
import { useMonacoTheme } from './useMonacoTheme';

export function MonacoDiffContent({
  original = '',
  modified = '',
  language = 'json',
  height = '100%',
  fontSize = 13,
  className = '',
  style,
  theme,
}: MonacoDiffContentProps) {
  useCurrentLocale();
  const resolvedTheme = useMonacoTheme(theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const originalModelRef = useRef<monaco.editor.ITextModel | null>(null);
  const modifiedModelRef = useRef<monaco.editor.ITextModel | null>(null);
  const editorStyle = useMemo(() => ({ height, ...style }), [height, style]);

  useEffect(() => {
    setupMonacoWorkers();
    if (!containerRef.current || editorRef.current) return undefined;
    const originalModel = monaco.editor.createModel(original, language);
    const modifiedModel = monaco.editor.createModel(modified, language);
    const editor = monaco.editor.createDiffEditor(containerRef.current, {
      automaticLayout: true,
      enableSplitViewResizing: true,
      fontSize,
      minimap: { enabled: false },
      originalEditable: false,
      readOnly: true,
      renderSideBySide: true,
      scrollBeyondLastLine: false,
      theme: resolvedTheme,
    });
    editor.setModel({ original: originalModel, modified: modifiedModel });
    editorRef.current = editor;
    originalModelRef.current = originalModel;
    modifiedModelRef.current = modifiedModel;
    return () => {
      editor.dispose();
      originalModel.dispose();
      modifiedModel.dispose();
      editorRef.current = null;
      originalModelRef.current = null;
      modifiedModelRef.current = null;
    };
  }, []);

  useEffect(() => {
    const model = originalModelRef.current;
    if (model && model.getValue() !== original) model.setValue(original);
  }, [original]);

  useEffect(() => {
    const model = modifiedModelRef.current;
    if (model && model.getValue() !== modified) model.setValue(modified);
  }, [modified]);

  useEffect(() => {
    if (originalModelRef.current) {
      monaco.editor.setModelLanguage(originalModelRef.current, language);
    }
    if (modifiedModelRef.current) {
      monaco.editor.setModelLanguage(modifiedModelRef.current, language);
    }
  }, [language]);

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize });
  }, [fontSize]);

  useEffect(() => {
    monaco.editor.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  return (
    <div
      ref={containerRef}
      className={`monaco-content monaco-diff-content monaco_editor ${className}`.trim()}
      style={editorStyle}
    />
  );
}
