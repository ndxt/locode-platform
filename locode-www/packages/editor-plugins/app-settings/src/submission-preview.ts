import type { SubmissionItem } from '@locode/specialty/submission-types';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { submissionDrafts } from './submission-draft';
import { submissionText as t } from './specialty-submission';

export async function saveSubmissionPreview(context: PluginContext, input: unknown) {
  const data = input as
    | {
        applicationId?: string;
        items?: SubmissionItem[];
        removeItemIds?: string[];
        noKnowledgeReason?: string;
      }
    | undefined;
  if (
    !context.backend?.userCode ||
    !data?.applicationId ||
    data.applicationId !== context.backend.applicationId
  )
    throw new Error(t('draftUnavailable'));

  const items = data.items ?? [];
  const removeIds = data.removeItemIds ?? [];
  const reason = data.noKnowledgeReason?.trim();
  if (
    !Array.isArray(items) ||
    !Array.isArray(removeIds) ||
    removeIds.some((id) => typeof id !== 'string' || !id.trim()) ||
    (items.length || removeIds.length ? !!reason : !reason) ||
    new Set(items.map((item) => item?.itemId)).size !== items.length ||
    items.some(
      (item) =>
        !item?.itemId?.trim() ||
        !item.entry?.title?.trim() ||
        !item.entry.summary?.trim() ||
        !item.entry.bodyMarkdown?.trim() ||
        !item.artifactRef?.trim() ||
        !item.anchor?.trim() ||
        !item.rationale?.trim() ||
        !['add', 'reuse', 'revise'].includes(item.proposal) ||
        !Array.isArray(item.sources),
    )
  )
    throw new Error(t('invalidPreview'));

  const removed = new Set(removeIds);
  if (items.some((item) => removed.has(item.itemId))) throw new Error(t('invalidPreview'));
  await submissionDrafts.update(data.applicationId, (draft) => {
    const byId = new Map(draft.items.map((item) => [item.itemId, item]));
    for (const id of removed) byId.delete(id);
    for (const item of items) byId.set(item.itemId, item);
    return {
      ...draft,
      items: [...byId.values()],
      checked: draft.checked.filter((id) => !removed.has(id)),
      noKnowledgeReason: reason,
    };
  });
  return { saved: items.length };
}
