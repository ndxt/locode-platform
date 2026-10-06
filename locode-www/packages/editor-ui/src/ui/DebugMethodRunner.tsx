import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Play, X } from 'lucide-react';
import { usePageDebugStore } from '../store/pageDebugStore';

export function DebugMethodRunner({ fileId, onClose }: { fileId: string; onClose: () => void }) {
  useCurrentLocale();
  const fileState = usePageDebugStore((state) => state.files[fileId]);
  const executeMethod = usePageDebugStore((state) => state.executeMethod);
  const methodNames = React.useMemo(
    () => fileState?.runtime?.getMethodNames?.() ?? [],
    [fileState?.runtime],
  );

  const [selectedMethod, setSelectedMethod] = React.useState<string>(methodNames[0] ?? '');
  const [paramsText, setParamsText] = React.useState<string>('{}');
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successText, setSuccessText] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!methodNames.length) {
      setSelectedMethod('');
      return;
    }
    if (!methodNames.includes(selectedMethod)) {
      setSelectedMethod(methodNames[0] ?? '');
    }
  }, [methodNames, selectedMethod]);

  const runMethod = React.useCallback(async () => {
    if (!selectedMethod.trim()) {
      setError(i18n.t('shellChrome.methodRunner.selectRequired', { ns: 'editorUi' }));
      return;
    }
    let parsedParams: Record<string, any> | undefined = undefined;
    const trimmed = paramsText.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedParams = parsed as Record<string, any>;
        } else {
          setError(i18n.t('shellChrome.methodRunner.objectRequired', { ns: 'editorUi' }));
          return;
        }
      } catch {
        setError(i18n.t('shellChrome.methodRunner.invalidParams', { ns: 'editorUi' }));
        return;
      }
    }
    setError(null);
    setSuccessText(null);
    setRunning(true);
    try {
      await executeMethod(fileId, selectedMethod, parsedParams);
      setSuccessText(
        i18n.t('shellChrome.methodRunner.executed', { ns: 'editorUi', method: selectedMethod }),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : i18n.t('shellChrome.methodRunner.failed', { ns: 'editorUi' }),
      );
    } finally {
      setRunning(false);
    }
  }, [executeMethod, fileId, paramsText, selectedMethod]);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/35"
      onClick={onClose}
    >
      <div
        className="w-[680px] max-w-[92vw] rounded border border-border-ide bg-bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-ide px-3 py-2">
          <div className="text-[12px] font-semibold text-text-primary">
            {i18n.t('shellChrome.methodRunner.title', { ns: 'editorUi' })}
          </div>
          <button
            type="button"
            className="rounded p-1 text-text-secondary hover:bg-hover-bg hover:text-text-primary"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
        <div className="grid grid-cols-[220px_1fr] gap-3 p-3">
          <div className="min-h-[260px] rounded border border-border-ide bg-bg-canvas p-2">
            <div className="mb-2 text-[11px] font-medium text-text-secondary">
              {i18n.t('shellChrome.methodRunner.list', { ns: 'editorUi' })}
            </div>
            <div className="max-h-[240px] overflow-auto">
              {methodNames.length === 0 ? (
                <div className="px-1 py-2 text-[11px] text-text-muted">
                  {i18n.t('shellChrome.methodRunner.empty', { ns: 'editorUi' })}
                </div>
              ) : (
                methodNames.map((name) => {
                  const active = selectedMethod === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`mb-1 flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-[11px] ${
                        active
                          ? 'bg-primary/15 text-primary'
                          : 'text-text-primary hover:bg-hover-bg'
                      }`}
                      onClick={() => setSelectedMethod(name)}
                    >
                      <Play size={10} />
                      <span className="truncate">{name}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          <div className="min-h-[260px] rounded border border-border-ide bg-bg-canvas p-2">
            <div className="mb-2 text-[11px] font-medium text-text-secondary">
              {i18n.t('shellChrome.methodRunner.params', { ns: 'editorUi' })}
            </div>
            <textarea
              className="h-[200px] w-full resize-none rounded border border-border-ide bg-bg-panel p-2 font-mono text-[11px] text-text-primary outline-none focus:border-primary/60"
              value={paramsText}
              onChange={(e) => setParamsText(e.target.value)}
              placeholder="{}"
            />
            {error ? <div className="mt-2 text-[11px] text-red-400">{error}</div> : null}
            {successText ? (
              <div className="mt-2 text-[11px] text-emerald-400">{successText}</div>
            ) : null}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                className="rounded border border-border-ide px-3 py-1 text-[11px] text-text-secondary hover:bg-hover-bg hover:text-text-primary"
                onClick={onClose}
              >
                {i18n.t('shellChrome.methodRunner.close', { ns: 'editorUi' })}
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-[11px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!selectedMethod || running || methodNames.length === 0}
                onClick={() => {
                  void runMethod();
                }}
              >
                <Play size={10} />
                {running
                  ? i18n.t('shellChrome.methodRunner.running', { ns: 'editorUi' })
                  : i18n.t('shellChrome.methodRunner.run', { ns: 'editorUi' })}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
