/**
 * "工作流办理页"模板（P2-4）：任务上下文参数（nodeInstId/flowInstId/userCode）+
 * 表单骨架 + 提交方法（validate → callGateway(需补选 API) → 成功提示返回）。
 * 由桥接器跳转打开时 URL query 自动成为 params.*。
 *
 * R8（交叉检查 B9）：F 自由链审批节点（approve.mode=F）追加"同意并转审"支持——
 * 表单增加"加签转审人"字段，并生成第三个按钮调用 submitTransfer 方法
 * （approvalResult=agree + nextApprover，链重开给被加签人，§4.4a）。
 */
export function createTaskPageTemplate(options?: { freeChain?: boolean }): Record<string, unknown> {
  const paramDefs = ['nodeInstId', 'flowInstId', 'userCode'];
  const freeChain = options?.freeChain === true;

  const formChildren: Record<string, unknown>[] = [
    {
      id: 'form-item-remark',
      component: 'Form.Item',
      props: { label: '审批意见', name: 'remark' },
      children: [{ id: 'input-remark', component: 'Input.TextArea', props: { rows: 3 } }],
    },
    {
      id: 'form-item-result',
      component: 'Form.Item',
      props: {
        label: '办理结果',
        name: 'result',
        rules: [{ required: true, message: '请选择办理结果' }],
      },
      children: [
        {
          id: 'select-result',
          component: 'Select',
          props: {
            options: [
              { value: 'agree', label: '同意' },
              { value: 'reject', label: '不同意' },
            ],
          },
        },
      ],
    },
  ];
  if (freeChain) {
    formChildren.push({
      id: 'form-item-next-approver',
      component: 'Form.Item',
      props: {
        label: '加签转审人',
        name: 'nextApprover',
        extra: '仅"同意并转审"时必填：填写用户代码，本环节将转交其继续审批',
      },
      children: [
        { id: 'input-next-approver', component: 'Input', props: { placeholder: '用户代码' } },
      ],
    });
  }

  const callGatewaySuccess = [
    { type: 'message', level: 'success', text: '提交成功' },
    { type: 'navigate', to: 'back' },
  ];
  const callGatewayError = [{ type: 'message', level: 'error', text: '提交失败，请重试' }];

  const methods: Record<string, unknown> = {
    submitTask: {
      params: [],
      body: [
        { type: 'validate', formRef: 'task-form' },
        {
          type: 'callGateway',
          method: 'POST',
          gatewayFileId: '',
          params: {},
          data: {
            nodeInstId: '{{ params.nodeInstId }}',
            userCode: '{{ params.userCode }}',
            form: '{{ values }}',
          },
          onSuccess: callGatewaySuccess,
          onError: callGatewayError,
        },
      ],
    },
  };
  const buttons: Record<string, unknown>[] = [
    {
      id: 'submit-button',
      component: 'Button',
      props: { type: 'primary', children: '提交流程' },
      events: {
        onClick: [{ type: 'callMethod', name: 'submitTask', params: {} }],
      },
    },
  ];
  if (freeChain) {
    methods.submitTransfer = {
      params: [],
      body: [
        { type: 'validate', formRef: 'task-form' },
        {
          type: 'callGateway',
          method: 'POST',
          gatewayFileId: '',
          params: {},
          data: {
            nodeInstId: '{{ params.nodeInstId }}',
            userCode: '{{ params.userCode }}',
            approvalResult: 'agree',
            approvalOpinion: '{{ values.remark }}',
            nextApprover: '{{ values.nextApprover }}',
            form: '{{ values }}',
          },
          onSuccess: callGatewaySuccess,
          onError: callGatewayError,
        },
      ],
    };
    buttons.push({
      id: 'transfer-button',
      component: 'Button',
      props: { children: '同意并转审' },
      events: {
        onClick: [{ type: 'callMethod', name: 'submitTransfer', params: {} }],
      },
    });
  }

  return {
    name: '工作流办理页',
    params: Object.fromEntries(paramDefs.map((name) => [name, ''])),
    paramsSchema: Object.fromEntries(paramDefs.map((name) => [name, { type: 'string' }])),
    methods,
    body: [
      {
        id: 'root-container',
        component: 'Container',
        props: { style: { minHeight: '100%', padding: 16 } },
        children: [
          {
            id: 'task-form',
            component: 'Form',
            props: { labelCol: { span: 4 }, wrapperCol: { span: 16 } },
            children: formChildren,
          },
          ...buttons,
        ],
      },
    ],
  };
}
