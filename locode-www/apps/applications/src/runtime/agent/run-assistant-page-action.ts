import { applicationsText as t } from '../../i18n';
import type {
  AgentRuntimeClient,
  AgentNavigationTarget,
  PageActionStatus,
} from './agent-runtime-client';
import type { AgentRuntimeContextValue } from './agent-runtime-context';
import type { AssistantPageWorkspace } from './assistant-page-workspace';

/** Coordinate one user/session-bound operation. Only the server supplies the result for the conversation. */
export async function runAssistantPageAction(
  client: AgentRuntimeClient,
  workspace: AssistantPageWorkspace,
  open: NonNullable<AgentRuntimeContextValue['openActionPage']>,
  sessionId: string,
  proposal: AgentNavigationTarget,
  current: () => boolean,
) {
  const { navigationId, pageAction } = proposal;
  const changed = () => new Error(t('assistantPageChanged'));
  if (!current() || !navigationId || !pageAction || pageAction.receipt) throw changed();
  let binding;
  const initialView = workspace.version;
  let reused = false;
  if (pageAction.mode === 'open') {
    const verified = await client.resolveNavigation(sessionId, proposal);
    if (
      !current() ||
      verified.navigationId !== navigationId ||
      verified.pageId !== proposal.pageId ||
      verified.applicationId !== proposal.applicationId ||
      verified.definitionDigest !== proposal.definitionDigest ||
      verified.pageAction?.actionId !== pageAction.actionId ||
      verified.pageAction.mode !== 'open'
    )
      throw changed();
    if (workspace.version !== initialView) throw changed();
    const opened = await open(verified);
    binding = opened.target;
    reused = !opened.created;
  } else {
    if (!pageAction.bindingId) throw changed();
    binding = {
      pageId: proposal.pageId,
      bindingId: pageAction.bindingId,
      definitionDigest: proposal.definitionDigest,
    };
  }
  if (!current()) throw changed();
  workspace.resolve(binding, pageAction.actionId);
  const verified = await client.resolvePageAction(sessionId, navigationId, binding.bindingId);
  const action = verified.pageAction;
  if (
    !current() ||
    verified.pageId !== binding.pageId ||
    verified.definitionDigest !== binding.definitionDigest ||
    verified.applicationId !== proposal.applicationId ||
    verified.navigationId !== navigationId ||
    !action ||
    action.actionId !== pageAction.actionId ||
    action.mode !== pageAction.mode ||
    action.bindingId !== binding.bindingId
  )
    throw changed();
  const { instance, isCurrent } = workspace.resolve(binding, action.actionId);
  const snapshot = instance.snapshot(action.actionId);
  if (
    reused &&
    Object.entries(snapshot).some(
      ([key, value]) =>
        value !== null &&
        value !== '' &&
        (!Object.hasOwn(action.values, key) || action.values[key] !== value),
    )
  ) {
    throw new Error(t('assistantPageFiltersChanged'));
  }
  const values = { ...snapshot, ...action.values };
  const changes = Object.fromEntries(
    Object.entries(action.values).filter(([key, value]) => value !== snapshot[key]),
  );
  let status: PageActionStatus;
  let answer: string | undefined;
  let answerGateway: string | undefined;
  try {
    const receipt = await instance.execute(
      { actionId: action.actionId, values: changes, requestId: navigationId },
      async (fileId) => {
        if (!current() || !isCurrent() || !action.gateways?.some((g) => g.gatewayFileId === fileId))
          throw changed();
        const response = await client.queryPageAction(
          sessionId,
          navigationId,
          binding.bindingId,
          fileId,
          values,
        );
        if (response.answer) {
          answer = response.answer;
          answerGateway = fileId;
        }
        return { status: 200, data: response.data, logs: [] };
      },
      () => current() && isCurrent(),
    );
    status = receipt.status;
    if (
      !receipt.calls.some(
        (call) => call.gatewayFileId === answerGateway && call.status === 'success',
      )
    )
      answer = undefined;
  } catch {
    status = 'failed';
  }
  if (!current()) throw changed();
  const revision = instance.revision;
  const filtersStillMatch = () => {
    try {
      const actual = instance.snapshot(action.actionId);
      return (
        Object.keys(actual).length === Object.keys(values).length &&
        Object.entries(values).every(([key, value]) => actual[key] === value)
      );
    } catch {
      return false;
    }
  };
  const result = await client.completePageAction(
    sessionId,
    navigationId,
    binding.bindingId,
    isCurrent() ? status : 'stale',
  );
  if (!current()) throw changed();
  const display =
    result.displayAnswer &&
    answer &&
    revision === instance.revision &&
    isCurrent() &&
    filtersStillMatch() &&
    (result.status === 'success' || result.status === 'partial');
  return {
    status: result.status,
    message: display ? answer + ' ' + result.message : result.message,
  };
}
