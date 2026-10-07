import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions, VditorTheme } from '@shenbi/vditor-tools';
import { IssueEditor, type IssueRelatedResource } from './IssueEditor';
import type { IssueSaveRegistry } from './save-registry';
import type { IssueRecord } from './types';
import './styles.css';

export { IssueSaveRegistry } from './save-registry';
export type { IssueRecord } from './types';
export type { IssueRelatedResource } from './IssueEditor';

export interface IssueFeedbackEditorProps {
  context: PluginContext;
  onCancel: () => void;
  onCreated: (issue: IssueRecord) => void;
  onSavingChange?: (saving: boolean) => void;
  saveRegistry?: IssueSaveRegistry;
  draftId?: string;
  relatedResource?: IssueRelatedResource;
  upload?: LocodeVditorUploadOptions;
  theme?: VditorTheme;
}

export function IssueFeedbackEditor(props: IssueFeedbackEditorProps) {
  return <IssueEditor {...props} feedback />;
}
