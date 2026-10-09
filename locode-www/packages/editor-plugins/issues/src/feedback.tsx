export { IssueFeedbackEditor, type IssueFeedbackEditorProps } from './feedback/IssueFeedbackEditor';
export {
  IssueFeedbackContent,
  type IssueFeedbackContentProps,
} from './feedback/IssueFeedbackContent';
export {
  IssueFeedbackCommentEditor,
  type IssueFeedbackCommentEditorProps,
} from './feedback/IssueFeedbackCommentEditor';
import './styles.css';

export { IssueSaveRegistry } from './save-registry';
export { IssueFeedbackDialog, type IssueFeedbackDialogProps } from './feedback/IssueFeedbackDialog';
export type { IssueComment, IssueRecord, IssuePage } from './types';
export type { IssueRelatedResource } from './IssueEditor';
export {
  addFeedbackComment,
  deleteFeedbackIssue,
  getFeedbackIssue,
  listFeedbackComments,
  listFeedbackIssues,
  prepareFeedbackAttachmentFolder,
  type FeedbackAttachmentFolder,
  updateFeedbackIssue,
} from './api';
