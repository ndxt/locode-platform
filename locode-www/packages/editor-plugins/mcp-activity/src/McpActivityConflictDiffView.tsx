import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { MonacoDiffContent } from '@shenbi/monaco-tools';
import './conflict-diff.css';

export function McpActivityConflictDiffView({
  params,
}: {
  params?: Record<string, unknown> | undefined;
}) {
  useCurrentLocale();
  const local = typeof params?.local === 'string' ? params.local : '';
  const remote = typeof params?.remote === 'string' ? params.remote : '';
  const language = typeof params?.language === 'string' ? params.language : 'json';
  const localLabel =
    typeof params?.localLabel === 'string'
      ? params.localLabel
      : i18n.t('diff.local', { ns: 'pluginMcpActivity' });
  const remoteLabel =
    typeof params?.remoteLabel === 'string'
      ? params.remoteLabel
      : i18n.t('diff.remote', { ns: 'pluginMcpActivity' });
  return (
    <section className="mcp-activity-diff">
      <header>
        <span>{localLabel}</span>
        <span>{remoteLabel}</span>
      </header>
      <MonacoDiffContent original={local} modified={remote} language={language} />
    </section>
  );
}
