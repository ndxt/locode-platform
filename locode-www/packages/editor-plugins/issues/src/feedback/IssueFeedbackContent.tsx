import type { PluginContext } from '@shenbi/editor-plugin-api';
import { VditorPreview, type VditorTheme } from '@shenbi/vditor-tools';
import { materializeIssueMarkdown } from '../markdown';

export interface IssueFeedbackContentProps {
  context: PluginContext;
  value: string;
  theme?: VditorTheme;
}

export function IssueFeedbackContent({ context, value, theme }: IssueFeedbackContentProps) {
  return (
    <VditorPreview
      value={materializeIssueMarkdown(value, context)}
      theme={theme}
      onLinkClick={(href, event) => {
        if (href.startsWith('#locode-resource/')) event.preventDefault();
      }}
    />
  );
}
