import { useEffect, useState } from 'react';
import { Button } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import { encodeAgentModelSelection, parseAgentRuntimeModelSelection } from '@shenbi/schema';
import { agentModelPreferenceKey, useAgentModelPreference } from './agent-model-preference';
import type { AgentRuntimeClient, AgentRuntimeModelOptions } from './agent-runtime-client';
import type { CapabilityScope } from './capability-store';

interface ModelDirectory {
  options: AgentRuntimeModelOptions;
  profile?: { modelProvider?: string; model: string } | undefined;
}

export function useAgentComposerModel(
  client: AgentRuntimeClient,
  scope: CapabilityScope | undefined,
  applicationId: string | undefined,
  profileId: string | undefined,
  configured: string | undefined,
  disabled: boolean,
) {
  const { t } = useTranslation('agentChat');
  const key = agentModelPreferenceKey(
    scope?.applicationId === applicationId ? scope : undefined,
    profileId,
  );
  // An embedded component can specify a default without a signed-in preference scope.
  const directoryKey =
    key ||
    (!scope && applicationId && profileId && configured
      ? JSON.stringify([applicationId, profileId])
      : undefined);
  const [preferred, setPreferred] = useAgentModelPreference(key);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    client: AgentRuntimeClient;
    scope: CapabilityScope | undefined;
    revision: number;
    directory?: ModelDirectory;
  }>();
  useEffect(() => {
    if (!directoryKey || !applicationId || !profileId) return;
    let active = true;
    const identity = { key: directoryKey, scope, client, revision };
    void Promise.all([
      client.listModelOptions(applicationId),
      client.getProfileModel(profileId, applicationId).catch(() => undefined),
    ]).then(
      ([options, profile]) => {
        if (active) setResult({ ...identity, directory: { options, profile } });
      },
      () => {
        if (active) setResult(identity);
      },
    );
    return () => {
      active = false;
    };
  }, [directoryKey, scope, applicationId, profileId, client, revision]);

  const loaded =
    result &&
    result.key === directoryKey &&
    result.scope === scope &&
    result.client === client &&
    result.revision === revision
      ? result
      : undefined;
  const directory = loaded?.directory;
  const loading = !!directoryKey && !loaded;
  const configuredModel = parseAgentRuntimeModelSelection(configured);
  const groups = directory?.options.providers ?? [];
  const available = new Set(
    groups.flatMap(({ provider, models }) =>
      models.map((model) => encodeAgentModelSelection(provider, model)),
    ),
  );
  const profile = directory?.profile;
  const defaultProvider = profile?.modelProvider || directory?.options.defaultProvider;
  const profileValue =
    defaultProvider && profile?.model
      ? encodeAgentModelSelection(defaultProvider, profile.model)
      : undefined;
  const configuredValue =
    configuredModel &&
    encodeAgentModelSelection(configuredModel.modelProvider, configuredModel.model);
  const catalogDefault =
    directory &&
    encodeAgentModelSelection(directory.options.defaultProvider, directory.options.defaultModel);
  const selected = [preferred, configuredValue, profileValue, catalogDefault].find(
    (value) => value && available.has(value),
  );
  const model = selected ? parseAgentRuntimeModelSelection(selected) : undefined;
  const currentName = model?.model || t('businessAssistant.model.applicationDefault');
  const retry = t('model.retry');
  const retryLoad = () => setRevision((value) => value + 1);
  const unverifiedPreference = !!preferred && !directory;

  const picker =
    directoryKey && loaded && !directory ? (
      <Button
        size="small"
        type="text"
        disabled={disabled}
        onClick={retryLoad}
        title={t('model.loadFailed')}
        aria-label={retry}
      >
        {t('model.loadFailed')} · {t('businessAssistant.model.retry')}
      </Button>
    ) : (
      <select
        aria-label={t('businessAssistant.model.switch')}
        title={loading ? t('model.loading') : currentName}
        disabled={disabled || !key || !available.size}
        value={selected || ''}
        // Sender prevents mousedown outside its textarea, which would suppress the native menu.
        onMouseDown={(event) => event.stopPropagation()}
        onChange={(event) => {
          if (event.target.value === 'retry') retryLoad();
          else setPreferred(event.target.value || undefined);
        }}
      >
        <option value="">
          {loading
            ? t('model.loading')
            : selected
              ? t('businessAssistant.model.followDefault')
              : currentName}
        </option>
        {directory && !profile && <option value="retry">{retry}</option>}
        {groups.map(({ provider, models }) => (
          <optgroup key={provider} label={provider}>
            {models.map((name) => (
              <option key={name} value={encodeAgentModelSelection(provider, name)}>
                {name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    );
  return { model, picker, submitDisabled: loading || unverifiedPreference };
}
