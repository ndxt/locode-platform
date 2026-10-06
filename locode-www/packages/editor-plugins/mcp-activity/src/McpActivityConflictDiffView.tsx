import { MonacoDiffContent } from '@shenbi/monaco-tools';
import './conflict-diff.css';

export function McpActivityConflictDiffView({
  params,
}: {
  params?: Record<string, unknown> | undefined;
}) {
  const local = typeof params?.local === 'string' ? params.local : '';
  const remote = typeof params?.remote === 'string' ? params.remote : '';
  const language = typeof params?.language === 'string' ? params.language : 'json';
  const localLabel = typeof params?.localLabel === 'string' ? params.localLabel : '本地未保存';
  const remoteLabel = typeof params?.remoteLabel === 'string' ? params.remoteLabel : 'MCP 远端版本';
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
