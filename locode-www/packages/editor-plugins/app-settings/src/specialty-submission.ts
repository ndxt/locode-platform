import type { SubmissionApplication, SubmissionDetail } from '@locode/specialty/submission-types';
import { i18n } from './i18n';

export const SUBMISSION_COMMANDS = {
  status: 'locode.specialtySubmission.status',
  detail: 'locode.specialtySubmission.detail',
  linked: 'locode.specialtySubmission.linked',
  submit: 'locode.specialtySubmission.submit',
  preview: 'locode.specialtySubmission.preview',
} as const;

export type InvokeSubmission = (command: string, payload?: unknown) => Promise<unknown>;

export function submissionText(key: string) {
  return i18n.t(`knowledgeSubmission.${key}`, { ns: 'pluginAppSettings' });
}

export function canUpdateSubmission(status: SubmissionApplication) {
  return Boolean(
    status.lastPublished &&
    status.latest &&
    ['published', 'no_release'].includes(status.latest.statusCode),
  );
}

export function canSupplementSubmission(status: SubmissionApplication, detail: SubmissionDetail) {
  return (
    detail.submissionId === status.latest?.submissionId &&
    (detail.statusCode === 'reviewing' ||
      detail.statusCode === 'ready' ||
      (detail.statusCode === 'no_release' &&
        Object.values(detail.decisions).some((row) => row.decision === 'reject')))
  );
}
