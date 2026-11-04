import type { ActionChain, PageSchema, SchemaNode } from '@shenbi/schema';
import type { ApproveRuleMode } from './approve-rule-value';
import { workflowText } from './i18n';

export interface TaskPageTemplateOptions {
  /** Existing runtime API identity selected from the workspace. */
  submitGatewayId: string;
  /** Absent for ordinary workflow tasks. */
  approvalMode?: ApproveRuleMode;
  /** Reuses the native read-only instance component; no application API is needed. */
  withFlowView?: boolean;
}

/** Builds a page only. The caller creates the workspace file and binds its identity. */
export function createTaskPageTemplate(
  options: TaskPageTemplateOptions,
): PageSchema & Record<string, unknown> {
  const submitGatewayId = options.submitGatewayId.trim();
  if (!submitGatewayId) throw new Error(workflowText('taskPageTemplate.submitApiRequired'));
  const approval = Boolean(options.approvalMode);
  const freeChain = options.approvalMode === 'F';
  const formChildren: SchemaNode[] = [
    {
      id: 'form-item-opinion',
      component: 'Form.Item',
      props: {
        label: workflowText(approval ? 'taskPageTemplate.opinion' : 'taskPageTemplate.remark'),
        name: approval ? 'approvalOpinion' : 'remark',
      },
      children: [{ id: 'input-opinion', component: 'Input.TextArea', props: { rows: 3 } }],
    },
  ];
  if (approval) {
    formChildren.push({
      id: 'form-item-result',
      component: 'Form.Item',
      props: {
        label: workflowText('taskPageTemplate.decision'),
        name: 'approvalResult',
        required: true,
        extra: workflowText('taskPageTemplate.returnHint'),
      },
      children: [
        {
          id: 'select-result',
          component: 'Select',
          props: {
            options: [
              { value: 'agree', label: workflowText('taskPageTemplate.agree') },
              { value: 'reject', label: workflowText('taskPageTemplate.reject') },
              { value: 'toStart', label: workflowText('taskPageTemplate.toStart') },
            ],
          },
        },
      ],
    });
  }
  if (freeChain) {
    formChildren.push({
      id: 'form-item-next-approver',
      component: 'Form.Item',
      props: {
        label: workflowText('taskPageTemplate.nextApprover'),
        name: 'nextApprover',
        extra: workflowText('taskPageTemplate.nextApproverHint'),
      },
      children: [{ id: 'input-next-approver', component: 'UserPicker', props: {} }],
    });
  }

  const finishSubmitting: ActionChain = [{ type: 'setState', key: 'submitting', value: false }];
  const submit: ActionChain = [
    {
      type: 'callGateway',
      method: 'POST',
      gatewayFileId: submitGatewayId,
      data: {
        nodeInstId: '{{ params.nodeInstId }}',
        flowInstId: '{{ params.flowInstId }}',
        userCode: '{{ params.userCode }}',
        grantorUser: '{{ params.grantor || undefined }}',
        form: '{{ values }}',
        ...(approval
          ? {
              approvalResult:
                "{{ values.approvalResult === 'toStart' ? 'reject' : values.approvalResult }}",
              approvalOpinion: '{{ values.approvalOpinion }}',
              rejectAction: "{{ values.approvalResult === 'toStart' ? 'toStart' : undefined }}",
            }
          : { nodeOptDesc: '{{ values.remark }}' }),
        ...(freeChain
          ? {
              nextApprover:
                "{{ values.approvalResult === 'agree' ? (values.nextApprover || undefined) : undefined }}",
            }
          : {}),
      },
      onSuccess: [
        { type: 'message', level: 'success', content: workflowText('taskPageTemplate.submitted') },
        { type: 'navigate', back: true },
      ],
      onError: [
        {
          type: 'message',
          level: 'error',
          content: `{{ error.message || ${JSON.stringify(workflowText('taskPageTemplate.submitFailed'))} }}`,
        },
      ],
      onFinally: finishSubmitting,
    },
  ];

  return {
    name: workflowText('taskPageTemplate.name'),
    description: workflowText('taskPageTemplate.description'),
    viewport: { mode: 'content', widthMode: 'fill' },
    params: {
      nodeInstId: '',
      flowInstId: '',
      flowOptId: '',
      userCode: '',
      grantor: '',
      mode: 'form',
    },
    paramsSchema: {
      nodeInstId: {
        kind: 'string',
        required: true,
        description: workflowText('taskPageTemplate.nodeInstId'),
      },
      flowInstId: {
        kind: 'string',
        required: true,
        description: workflowText('taskPageTemplate.flowInstId'),
      },
      userCode: {
        kind: 'string',
        required: true,
        description: workflowText('taskPageTemplate.userCode'),
      },
      grantor: { kind: 'string', description: workflowText('taskPageTemplate.grantor') },
      flowOptId: { kind: 'string', description: workflowText('taskPageTemplate.flowOptId') },
      mode: {
        kind: 'string',
        enum: ['form', 'view'],
        description: workflowText('taskPageTemplate.openMode'),
      },
    },
    state: { submitting: { type: 'boolean', default: false } },
    methods: {
      submitTask: {
        params: [],
        body: [
          {
            type: 'condition',
            if: "{{ params.mode !== 'view' && !state.submitting }}",
            then: [
              { type: 'setState', key: 'submitting', value: true },
              {
                type: 'validate',
                formRef: 'task-form',
                onSuccess: submit,
                onError: finishSubmitting,
              },
            ],
          },
        ],
      },
    },
    body: [
      {
        id: 'root-container',
        component: 'Container',
        props: { style: { minHeight: '100%', padding: 16 } },
        children: [
          ...(options.withFlowView !== false
            ? [
                {
                  id: 'task-flow-instance',
                  component: 'FlowInstanceView',
                  props: { flowInstId: '{{ params.flowInstId }}', height: 420 },
                } satisfies SchemaNode,
              ]
            : []),
          {
            id: 'task-form',
            component: 'Form',
            props: {
              labelCol: { span: 4 },
              wrapperCol: { span: 16 },
              disabled: "{{ params.mode === 'view' }}",
            },
            children: formChildren,
          },
          {
            id: 'submit-button',
            component: 'Button',
            props: {
              type: 'primary',
              loading: '{{ state.submitting }}',
              disabled: "{{ params.mode === 'view' || state.submitting }}",
            },
            children: workflowText('taskPageTemplate.submit'),
            events: { onClick: [{ type: 'callMethod', name: 'submitTask', params: {} }] },
          },
        ],
      },
    ],
  };
}
