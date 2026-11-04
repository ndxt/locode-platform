import { describe, expect, it, vi } from 'vitest';
import type { ActionChain, ExpressionContext } from '@shenbi/schema';
import { executeActions, type ExecutorOptions } from '../../../engine/src/runtime/action-executor';
import { createTaskPageTemplate } from './flow-task-page-template';

type ApprovalMode = 'S' | 'O' | 'W' | 'L' | 'F';

function createHarness(
  values: Record<string, unknown>,
  approvalMode?: ApprovalMode,
  mode = 'form',
) {
  const template = createTaskPageTemplate({
    submitGatewayId: 'submit-api',
    ...(approvalMode ? { approvalMode } : {}),
  });
  const state = Object.fromEntries(
    Object.entries(template.state as Record<string, { default: unknown }>).map(([key, field]) => [
      key,
      field.default,
    ]),
  );
  const ctx: ExpressionContext = {
    state,
    params: { nodeInstId: 'task-1', flowInstId: 'flow-1', userCode: 'reviewer-1', mode },
    computed: {},
    ds: {},
    utils: {},
    refs: {},
  };
  const validateFields = vi.fn().mockResolvedValue(values);
  const gatewayExecutor = vi
    .fn<NonNullable<ExecutorOptions['gatewayExecutor']>>()
    .mockResolvedValue({ status: 200, data: {}, logs: [] });
  const message = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  const router = { back: vi.fn(), push: vi.fn() };
  const options: ExecutorOptions = {
    methods: template.methods as ExecutorOptions['methods'],
    dataSources: {},
    refs: { 'task-form': { validateFields } },
    gatewayExecutor,
    message,
    router,
  };
  // Mirror the page runtime's state update so a second click observes the in-flight state.
  const dispatch: Parameters<typeof executeActions>[2] = (action) => {
    if (action.type === 'SET') state[action.key] = action.value;
  };
  const submit = () =>
    executeActions(
      [{ type: 'callMethod', name: 'submitTask' }] satisfies ActionChain,
      ctx,
      dispatch,
      options,
    );
  const requestBody = () => gatewayExecutor.mock.calls[0]![1].body as Record<string, unknown>;
  return { submit, state, validateFields, gatewayExecutor, message, router, requestBody };
}

describe('generated task page actions in the real action executor', () => {
  it('does not validate, submit or navigate when opened for viewing', async () => {
    const h = createHarness({ approvalResult: 'agree' }, 'S', 'view');

    await h.submit();

    expect(h.validateFields).not.toHaveBeenCalled();
    expect(h.gatewayExecutor).not.toHaveBeenCalled();
    expect(h.router.back).not.toHaveBeenCalled();
    expect(h.state.submitting).toBe(false);
  });
  it.each(['S', 'O', 'W', 'L'] as const)(
    'submits validated %s approval values once and returns only after success',
    async (mode) => {
      const values = { approvalResult: 'agree', approvalOpinion: 'Reviewed' };
      const h = createHarness(values, mode);

      await h.submit();

      expect(h.validateFields).toHaveBeenCalledTimes(1);
      expect(h.gatewayExecutor).toHaveBeenCalledTimes(1);
      expect(h.gatewayExecutor).toHaveBeenCalledWith(
        'submit-api',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(h.requestBody()).toMatchObject({
        nodeInstId: 'task-1',
        userCode: 'reviewer-1',
        approvalResult: 'agree',
        approvalOpinion: 'Reviewed',
        form: values,
      });
      expect(h.requestBody().nextApprover).toBeUndefined();
      expect(h.requestBody().rejectAction).toBeUndefined();
      expect(h.message.success).toHaveBeenCalledWith('提交成功');
      expect(h.router.back).toHaveBeenCalledTimes(1);
      expect(h.router.push).not.toHaveBeenCalled();
      expect(h.state.submitting).toBe(false);
    },
  );

  it('keeps an ordinary task submission free of approval semantics', async () => {
    const values = { description: 'Completed', amount: 7 };
    const h = createHarness(values);

    await h.submit();

    expect(h.requestBody()).toMatchObject({
      nodeInstId: 'task-1',
      userCode: 'reviewer-1',
      form: values,
    });
    for (const key of ['approvalResult', 'approvalOpinion', 'rejectAction', 'nextApprover']) {
      expect(h.requestBody()).not.toHaveProperty(key);
    }
  });

  it('does not call the API or navigate when form validation fails', async () => {
    const h = createHarness({}, 'S');
    h.validateFields.mockRejectedValue(new Error('Invalid form'));

    await h.submit();

    expect(h.gatewayExecutor).not.toHaveBeenCalled();
    expect(h.message.success).not.toHaveBeenCalled();
    expect(h.router.back).not.toHaveBeenCalled();
    expect(h.state.submitting).toBe(false);
  });

  it('keeps the page open and releases submitting state when the API fails', async () => {
    const h = createHarness({ approvalResult: 'agree', approvalOpinion: 'Reviewed' }, 'S');
    h.gatewayExecutor.mockRejectedValue(new Error('Request failed'));

    await h.submit();

    expect(h.gatewayExecutor).toHaveBeenCalledTimes(1);
    expect(h.message.error).toHaveBeenCalled();
    expect(h.message.success).not.toHaveBeenCalled();
    expect(h.router.back).not.toHaveBeenCalled();
    expect(h.state.submitting).toBe(false);
  });

  it('passes the next approver for an agreeing F task', async () => {
    const h = createHarness(
      { approvalResult: 'agree', approvalOpinion: 'Continue review', nextApprover: 'reviewer-2' },
      'F',
    );

    await h.submit();

    expect(h.requestBody()).toMatchObject({ approvalResult: 'agree', nextApprover: 'reviewer-2' });
  });

  it('finishes F approval without a next approver when the field is blank', async () => {
    const h = createHarness(
      { approvalResult: 'agree', approvalOpinion: 'Completed', nextApprover: '' },
      'F',
    );

    await h.submit();

    expect(h.requestBody().approvalResult).toBe('agree');
    expect(h.requestBody().nextApprover).toBeUndefined();
  });

  it('sends an ordinary rejection without a transfer or a rejection-policy override', async () => {
    const h = createHarness(
      { approvalResult: 'reject', approvalOpinion: 'Declined', nextApprover: 'reviewer-2' },
      'F',
    );

    await h.submit();

    expect(h.requestBody()).toMatchObject({
      approvalResult: 'reject',
      approvalOpinion: 'Declined',
    });
    expect(h.requestBody().nextApprover).toBeUndefined();
    expect(h.requestBody().rejectAction).toBeUndefined();
  });

  it('maps an explicit return to the initiator to reject plus toStart', async () => {
    const h = createHarness(
      { approvalResult: 'toStart', approvalOpinion: 'Please revise', nextApprover: 'reviewer-2' },
      'F',
    );

    await h.submit();

    expect(h.requestBody()).toMatchObject({
      approvalResult: 'reject',
      approvalOpinion: 'Please revise',
      rejectAction: 'toStart',
    });
    expect(h.requestBody().nextApprover).toBeUndefined();
  });

  it('does not send a second request while the first submission is awaiting its response', async () => {
    const h = createHarness({ approvalResult: 'agree', approvalOpinion: 'Reviewed' }, 'S');
    let complete!: () => void;
    h.gatewayExecutor.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = () => resolve({ status: 200, data: {}, logs: [] });
        }),
    );

    const firstSubmission = h.submit();
    await vi.waitFor(() => expect(h.gatewayExecutor).toHaveBeenCalledTimes(1));
    await h.submit();
    expect(h.gatewayExecutor).toHaveBeenCalledTimes(1);
    complete();
    await firstSubmission;
    expect(h.router.back).toHaveBeenCalledTimes(1);
    expect(h.state.submitting).toBe(false);
  });
});
