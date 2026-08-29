/**
 * "工作流办理页"模板（P2-4）：任务上下文参数（nodeInstId/flowInstId/userCode）+
 * 表单骨架 + 提交方法（validate → callGateway(需补选 API) → 成功提示返回）。
 * 由桥接器跳转打开时 URL query 自动成为 params.*。
 *
 * R8（交叉检查 B9）：F 自由链审批节点（approve.mode=F）追加"同意并转审"支持——
 * 表单增加"加签转审人"字段，并生成第三个按钮调用 submitTransfer 方法
 * （approvalResult=agree + nextApprover，链重开给被加签人，§4.4a）。
 *
 * 增强批 E-5：审批节点（任意模式）追加"审批记录"只读区块——页面挂载时经
 * loadApprovals 方法拉取该流程的审批明细（viewFlow 类 API，生成后需补选）
 * 写入 state.approvalRecords，用 Table 渲染（审批人/结果/意见/时间），
 * 实现审批意见互见（会签/逐层场景后续审批人可见前序意见）。
 */
export function createTaskPageTemplate(options?: {
  freeChain?: boolean;
  /** 审批节点：生成审批记录只读区块（意见互见，E-5） */
  withApproveRecords?: boolean;
}): Record<string, unknown> {
  const paramDefs = ['nodeInstId', 'flowInstId', 'userCode'];
  const freeChain = options?.freeChain === true;
  const withApproveRecords = options?.withApproveRecords === true;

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
        // E-5 顺带升级：系统选人组件（值为 userCode），消灭手填错别字（E-1 校验双保险）
        {
          id: 'input-next-approver',
          component: 'UserPicker',
          props: { placeholder: '请选择人员' },
        },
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

  // E-5：审批记录只读区块（意见互见）——挂载时拉取审批明细写入 state，Table 渲染
  const recordNodes: Record<string, unknown>[] = [];
  if (withApproveRecords) {
    methods.loadApprovals = {
      params: [],
      body: [
        {
          type: 'callGateway',
          method: 'POST',
          gatewayFileId: '',
          params: {},
          data: { flowInstId: '{{ params.flowInstId }}' },
          onSuccess: [{ type: 'setState', key: 'approvalRecords', value: '{{ response }}' }],
          onError: [],
        },
      ],
    };
    recordNodes.push(
      {
        id: 'approve-records-title',
        component: 'Typography.Text',
        props: { strong: true, children: '审批记录' },
      },
      {
        id: 'approve-records-table',
        component: 'Table',
        props: {
          size: 'small',
          pagination: false,
          rowKey: 'userCode',
          dataSource: '{{ state.approvalRecords }}',
          columns: [
            { title: '审批人', dataIndex: 'userCode' },
            { title: '结果', dataIndex: 'result' },
            { title: '意见', dataIndex: 'opinion' },
            { title: '时间', dataIndex: 'time' },
          ],
          locale: { emptyText: '暂无审批记录' },
        },
      },
    );
  }

  return {
    name: '工作流办理页',
    params: Object.fromEntries(paramDefs.map((name) => [name, ''])),
    paramsSchema: Object.fromEntries(paramDefs.map((name) => [name, { type: 'string' }])),
    ...(withApproveRecords
      ? {
          state: { approvalRecords: { type: 'array', default: [] } },
          lifecycle: { onMount: [{ type: 'callMethod', name: 'loadApprovals', params: {} }] },
        }
      : {}),
    methods,
    body: [
      {
        id: 'root-container',
        component: 'Container',
        props: { style: { minHeight: '100%', padding: 16 } },
        children: [
          ...recordNodes,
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
