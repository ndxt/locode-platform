import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions, VditorTheme } from '@shenbi/vditor-tools';
import { IssueEditor, type IssueRelatedResource } from '../IssueEditor';
import type { IssueSaveRegistry } from '../save-registry';
import type { IssueRecord } from '../types';

export interface IssueFeedbackEditorProps {
  context: PluginContext;
  existingIssue?: IssueRecord;
  onCancel: () => void;
  onCreated?: (issue: IssueRecord) => void;
  onUpdated?: (issue: IssueRecord) => void;
  onSavingChange?: (saving: boolean) => void;
  saveRegistry?: IssueSaveRegistry;
  draftId?: string;
  relatedResource?: IssueRelatedResource;
  upload?: LocodeVditorUploadOptions;
  theme?: VditorTheme;
}

export function IssueFeedbackEditor({ existingIssue, ...props }: IssueFeedbackEditorProps) {
  const identity = `${props.context.backend?.applicationId}:${props.context.backend?.userCode}:${existingIssue?.taskId ?? 'new'}`;
  return (
    <IssueEditor
      key={identity}
      {...props}
      {...(existingIssue ? { issue: existingIssue } : {})}
      feedback
    />
  );
}
