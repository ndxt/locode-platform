import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Check } from 'lucide-react';
import type { ContextValueSchema } from '@shenbi/schema';
import {
  BUILTIN_STATE_PRESETS,
  getDefaultSelectedFieldKeys,
  buildPresetFromTemplate,
  type StatePresetTemplate,
  type StatePresetBuildResult,
} from '@shenbi/schema';
import { ContextTypePicker, type HostCommandExecute } from './ContextMetadataSchemaPicker';

export interface StatePresetTemplatePickerProps {
  /** Host command executor for metadata import. */
  executeCommand?: HostCommandExecute | undefined;
  /** Full plugin context for gateway file type options. */
  pluginContext?: unknown;
  /**
   * Called whenever the user's selection produces a valid preset result,
   * or `null` when nothing valid is selected.
   */
  onResultChange: (result: StatePresetBuildResult | null) => void;
  /** Test ID prefix for all interactive elements. */
  testIdPrefix?: string | undefined;
}

export function StatePresetTemplatePicker({
  executeCommand,
  pluginContext,
  onResultChange,
  testIdPrefix = 'state-preset',
}: StatePresetTemplatePickerProps) {
  useCurrentLocale();
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [selectedFieldKeys, setSelectedFieldKeys] = useState<Set<string>>(() => new Set());
  const [rowSchema, setRowSchema] = useState<ContextValueSchema | null>(null);
  const [showMetadataPicker, setShowMetadataPicker] = useState(false);

  const activeTemplate = useMemo(
    () => BUILTIN_STATE_PRESETS.find((t) => t.id === activeTemplateId) ?? null,
    [activeTemplateId],
  );

  const needsRowSchema = activeTemplate?.requiresRowSchema === true;
  const hasRowSchemaFields =
    activeTemplate?.fields.some((f) => f.injectRowSchema && selectedFieldKeys.has(f.key)) ?? false;

  // Build result whenever selection changes
  const presetResult = useMemo<StatePresetBuildResult | null>(() => {
    if (!activeTemplate || selectedFieldKeys.size === 0) {
      return null;
    }
    return buildPresetFromTemplate(activeTemplate, selectedFieldKeys, rowSchema ?? undefined);
  }, [activeTemplate, selectedFieldKeys, rowSchema]);

  useEffect(() => {
    onResultChange(presetResult);
  }, [onResultChange, presetResult]);

  const handleSelectTemplate = (template: StatePresetTemplate) => {
    if (activeTemplateId === template.id) {
      // Collapse
      setActiveTemplateId(null);
      setSelectedFieldKeys(new Set());
      setRowSchema(null);
      setShowMetadataPicker(false);
      return;
    }
    setActiveTemplateId(template.id);
    setSelectedFieldKeys(getDefaultSelectedFieldKeys(template));
    setRowSchema(null);
    setShowMetadataPicker(false);
  };

  const handleToggleField = (key: string) => {
    setSelectedFieldKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  return (
    <div className="flex min-h-0 flex-col gap-2" data-testid={`${testIdPrefix}-picker`}>
      {BUILTIN_STATE_PRESETS.map((template) => {
        const isActive = activeTemplateId === template.id;
        return (
          <div
            key={template.id}
            className={[
              'overflow-hidden rounded border transition-colors',
              isActive
                ? 'border-primary/30 bg-primary/[0.03]'
                : 'border-border-ide/50 bg-bg-sidebar/30 hover:border-primary/20',
            ].join(' ')}
          >
            {/* Template header */}
            <button
              type="button"
              data-testid={`${testIdPrefix}-${template.id}`}
              onClick={() => handleSelectTemplate(template)}
              className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
            >
              {isActive ? (
                <ChevronDown size={13} className="shrink-0 text-primary" />
              ) : (
                <ChevronRight size={13} className="shrink-0 text-text-secondary" />
              )}
              <span
                className={[
                  'min-w-0 flex-1 text-[11px] font-medium',
                  isActive ? 'text-primary' : 'text-text-primary/90',
                ].join(' ')}
              >
                {i18n.t(`contextUi.presetTemplates.${template.id}.label`, { ns: 'editorUi' })}
              </span>
              {isActive && selectedFieldKeys.size > 0 ? (
                <span className="shrink-0 rounded bg-primary/10 px-1.5 text-[10px] text-primary">
                  {selectedFieldKeys.size} / {template.fields.length}
                </span>
              ) : null}
            </button>

            {/* Template body – only when active */}
            {isActive ? (
              <div className="flex flex-col gap-2 border-t border-border-ide/40 px-2.5 py-2">
                <div className="text-[10px] text-text-secondary/70">
                  {i18n.t(`contextUi.presetTemplates.${template.id}.description`, {
                    ns: 'editorUi',
                  })}
                </div>

                {/* Field list */}
                <div className="flex flex-col gap-0.5 rounded border border-border-ide/50 bg-bg-panel">
                  {template.fields.map((field) => {
                    const checked = selectedFieldKeys.has(field.key);
                    return (
                      <label
                        key={field.key}
                        className="flex cursor-pointer items-start gap-2 border-b border-border-ide/30 px-2 py-1.5 last:border-b-0 hover:bg-text-primary/[0.03]"
                      >
                        <input
                          type="checkbox"
                          data-testid={`${testIdPrefix}-field-${field.key}`}
                          checked={checked}
                          onChange={() => handleToggleField(field.key)}
                          className="mt-0.5"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-mono text-[11px] text-primary">
                              {field.key}
                            </span>
                            <span className="shrink-0 rounded bg-text-primary/5 px-1 text-[10px] text-text-secondary">
                              {field.schema.kind}
                            </span>
                            {field.injectRowSchema ? (
                              <span className="shrink-0 rounded bg-blue-500/10 px-1 text-[10px] text-blue-500">
                                {i18n.t('contextUi.preset.rowData', { ns: 'editorUi' })}
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-text-secondary/70">
                            {i18n.t(
                              `contextUi.presetTemplates.${template.id}.fields.${field.key}.label`,
                              { ns: 'editorUi' },
                            )}{' '}
                            —{' '}
                            {i18n.t(
                              `contextUi.presetTemplates.${template.id}.fields.${field.key}.description`,
                              { ns: 'editorUi' },
                            )}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Quick actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-select-all`}
                    onClick={() => setSelectedFieldKeys(new Set(template.fields.map((f) => f.key)))}
                    className="h-[22px] rounded px-1.5 text-[10px] text-primary hover:bg-primary/10"
                  >
                    {i18n.t('contextUi.actions.selectAll', { ns: 'editorUi' })}
                  </button>
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-clear-all`}
                    onClick={() => setSelectedFieldKeys(new Set())}
                    className="h-[22px] rounded px-1.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
                  >
                    {i18n.t('contextUi.actions.clear', { ns: 'editorUi' })}
                  </button>

                  {/* Metadata import trigger for row-schema templates */}
                  {needsRowSchema && hasRowSchemaFields ? (
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-import-schema`}
                      onClick={() => setShowMetadataPicker((v) => !v)}
                      className={[
                        'ml-auto flex h-[22px] items-center gap-1 rounded px-1.5 text-[10px]',
                        rowSchema
                          ? 'bg-green-500/10 text-green-600'
                          : 'bg-primary/10 text-primary hover:bg-primary/15',
                      ].join(' ')}
                    >
                      {rowSchema ? (
                        <>
                          <Check size={10} />
                          {i18n.t('contextUi.preset.rowImported', { ns: 'editorUi' })}
                        </>
                      ) : (
                        i18n.t('contextUi.preset.importMetadata', { ns: 'editorUi' })
                      )}
                    </button>
                  ) : null}
                </div>

                {/* Inline metadata picker */}
                {showMetadataPicker && needsRowSchema ? (
                  <div className="rounded border border-primary/20 bg-bg-sidebar/40 p-2">
                    <ContextTypePicker
                      executeCommand={executeCommand}
                      pluginContext={pluginContext}
                      onSchemaChange={setRowSchema}
                      testIdPrefix={`${testIdPrefix}-metadata`}
                      fieldListClassName="max-h-[180px] min-h-[96px]"
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
