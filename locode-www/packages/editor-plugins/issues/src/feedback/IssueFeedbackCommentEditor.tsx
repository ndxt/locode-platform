import { useCallback, useRef } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  getVditorPreviewUrl,
  VditorContent,
  type LocodeVditorUploadOptions,
  type VditorTheme,
} from '@shenbi/vditor-tools';
import {
  canonicalizeIssueMarkdown,
  createResourceHint,
  materializeIssueMarkdown,
} from '../markdown';

export interface IssueFeedbackCommentEditorProps {
  context: PluginContext;
  value: string;
  onChange: (value: string) => void;
  upload?: LocodeVditorUploadOptions | undefined;
  theme?: VditorTheme;
  disabled?: boolean;
}

export function IssueFeedbackCommentEditor({
  context,
  value,
  onChange,
  upload,
  theme,
  disabled = false,
}: IssueFeedbackCommentEditorProps) {
  const contextRef = useRef(context);
  contextRef.current = context;
  const resourceHint = useCallback(
    (keyword: string) => createResourceHint(contextRef.current)(keyword),
    [],
  );
  return (
    <VditorContent
      value={materializeIssueMarkdown(value, context)}
      onChange={(next) => onChange(canonicalizeIssueMarkdown(next))}
      theme={theme}
      readOnly={disabled}
      className="issues-comment-editor"
      minHeight={180}
      options={{ hint: { delay: 150, extend: [{ key: '@', hint: resourceHint }] } }}
      upload={{
        folderPath: 'attachments/feedback',
        accept: 'image/png,image/jpeg,image/webp,image/gif',
        allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
        maxFileSize: 10 * 1024 * 1024,
        backend: context.backend,
        resolveUrl: getVditorPreviewUrl,
        ...upload,
        commandExecutor: undefined,
      }}
    />
  );
}
