import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

// Transfer
export const transferContract: ComponentContract = {
  componentType: 'Transfer',
  runtimeType: 'antd.Transfer',
  category: 'data-entry',
  icon: 'ArrowLeftRight',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    dataSource: {
      type: 'array',
      allowExpression: true,
      description: '数据源',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
    },
    filterOption: {
      type: 'function',
      description: '根据搜索内容筛选数据项',
    },
    listStyle: {
      type: 'any',
      allowExpression: true,
      description: '两个穿梭框的自定义样式',
    },
    locale: {
      type: 'object',
      allowExpression: true,
      description: '各种语言',
    },
    oneWay: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '单向样式',
    },
    operations: {
      type: 'array',
      default: ['>', '<'],
      allowExpression: true,
      description: '操作集合',
    },
    operationStyle: {
      type: 'object',
      allowExpression: true,
      description: '操作栏的自定义样式',
    },
    pagination: {
      type: 'any',
      allowExpression: true,
      description: '分页配置',
    },
    render: {
      type: 'function',
      description: '每行数据渲染函数',
    },
    selectedKeys: {
      type: 'array',
      allowExpression: true,
      description: '设置哪些项应该被选中',
    },
    showSearch: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否显示搜索框',
    },
    showSelectAll: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否展示全选勾选框',
    },
    status: {
      type: 'enum',
      enum: ['error', 'warning'],
      allowExpression: true,
      description: '校验状态',
    },
    targetKeys: {
      type: 'array',
      allowExpression: true,
      description: '显示在右侧框数据的 key 集合',
    },
    titles: {
      type: 'array',
      allowExpression: true,
      description: '标题集合',
    },
  }),
  events: {
    onChange: {
      description: '选项在两栏之间转移时的回调函数',
      params: [
        { name: 'targetKeys', type: 'any[]' },
        { name: 'direction', type: 'string' },
        { name: 'moveKeys', type: 'any[]' },
      ],
    },
    onScroll: {
      description: '选项列表滚动时的回调函数',
      params: [
        { name: 'direction', type: 'string' },
        { name: 'event', type: 'Event' },
      ],
    },
    onSearch: {
      description: '搜索框内容时改变时的回调函数',
      params: [
        { name: 'direction', type: 'string' },
        { name: 'value', type: 'string' },
      ],
    },
    onSelectChange: {
      description: '选中项发生改变时的回调函数',
      params: [
        { name: 'sourceSelectedKeys', type: 'any[]' },
        { name: 'targetSelectedKeys', type: 'any[]' },
      ],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};

// TreeSelect
export const treeSelectContract: ComponentContract = {
  componentType: 'TreeSelect',
  runtimeType: 'antd.TreeSelect',
  category: 'data-entry',
  icon: 'TreePine',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    allowClear: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否显示清除按钮',
    },
    autoClearSearchValue: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否在选中项后清空搜索框',
    },
    defaultValue: {
      type: 'any',
      description: '默认值',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
    },
    dropdownMatchSelectWidth: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '下拉菜单和选择器同宽',
    },
    dropdownRender: {
      type: 'function',
      description: '自定义下拉框内容',
    },
    fieldNames: {
      type: 'object',
      allowExpression: true,
      description: '自定义字段名',
    },
    filterTreeNode: {
      type: 'function',
      description: '筛选节点的方法',
    },
    labelInValue: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否把每个选项的 label 包装到 value 中',
    },
    loadData: {
      type: 'function',
      description: '异步加载数据',
    },
    maxTagCount: {
      type: 'any',
      allowExpression: true,
      description: '最多显示多少个 tag',
    },
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否支持多选',
    },
    open: {
      type: 'boolean',
      allowExpression: true,
      description: '是否展开下拉菜单',
    },
    placeholder: {
      type: 'string',
      allowExpression: true,
      description: '输入框占位文本',
    },
    searchValue: {
      type: 'string',
      allowExpression: true,
      description: '搜索框的值',
    },
    showCheckedStrategy: {
      type: 'enum',
      enum: ['SHOW_ALL', 'SHOW_PARENT', 'SHOW_CHILD'],
      allowExpression: true,
      description: '回显策略',
    },
    showSearch: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否支持搜索',
    },
    size: {
      type: 'enum',
      enum: ['large', 'middle', 'small'],
      allowExpression: true,
      description: '选择器大小',
    },
    status: {
      type: 'enum',
      enum: ['error', 'warning'],
      allowExpression: true,
      description: '校验状态',
    },
    treeCheckable: {
      type: 'any',
      allowExpression: true,
      description: '是否显示 checkbox',
    },
    treeData: {
      type: 'array',
      allowExpression: true,
      description: 'treeNodes 数据',
    },
    treeDefaultExpandAll: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '默认展开所有树节点',
    },
    treeDefaultExpandedKeys: {
      type: 'array',
      allowExpression: true,
      description: '默认展开的树节点',
    },
    treeExpandedKeys: {
      type: 'array',
      allowExpression: true,
      description: '展开的树节点',
    },
    value: {
      type: 'any',
      allowExpression: true,
      description: '当前选中的值',
    },
  }),
  events: {
    onChange: {
      description: '选中树节点时调用此函数',
      params: [
        { name: 'value', type: 'any' },
        { name: 'label', type: 'any' },
        { name: 'extra', type: 'object' },
      ],
    },
    onSearch: {
      description: '搜索时调用此函数',
      params: [{ name: 'value', type: 'string' }],
    },
    onSelect: {
      description: '选中树节点时调用此函数',
      params: [
        { name: 'value', type: 'any' },
        { name: 'node', type: 'object' },
        { name: 'extra', type: 'object' },
      ],
    },
    onTreeExpand: {
      description: '展开节点时调用此函数',
      params: [{ name: 'expandedKeys', type: 'any[]' }],
    },
    onDropdownVisibleChange: {
      description: '展开下拉菜单的回调',
      params: [{ name: 'visible', type: 'boolean' }],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};

// Upload
export const uploadContract: ComponentContract = {
  componentType: 'Upload',
  runtimeType: 'antd.Upload',
  category: 'data-entry',
  icon: 'Upload',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    accept: {
      type: 'string',
      allowExpression: true,
      description: '接受上传的文件类型',
    },
    action: {
      type: 'string',
      allowExpression: true,
      description: '上传的地址',
    },
    beforeUpload: {
      type: 'function',
      description: '上传文件之前的钩子',
    },
    data: {
      type: 'any',
      allowExpression: true,
      description: '上传所需额外参数或返回上传额外参数的方法',
    },
    defaultFileList: {
      type: 'array',
      description: '默认已经上传的文件列表',
    },
    directory: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '支持上传文件夹',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
    },
    fileList: {
      type: 'array',
      allowExpression: true,
      description: '已经上传的文件列表',
    },
    headers: {
      type: 'object',
      allowExpression: true,
      description: '设置上传的请求头部',
    },
    listType: {
      type: 'enum',
      enum: ['text', 'picture', 'picture-card'],
      default: 'text',
      allowExpression: true,
      description: '上传列表的内建样式',
    },
    maxCount: {
      type: 'number',
      allowExpression: true,
      description: '限制上传数量',
    },
    method: {
      type: 'enum',
      enum: ['POST', 'PUT', 'GET'],
      default: 'POST',
      allowExpression: true,
      description: '上传请求的 http method',
    },
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否支持多选文件',
    },
    name: {
      type: 'string',
      default: 'file',
      allowExpression: true,
      description: '发到后台的文件参数名',
    },
    openFileDialogOnClick: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '点击打开文件对话框',
    },
    progress: {
      type: 'object',
      allowExpression: true,
      description: '进度条相关配置',
    },
    showUploadList: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '是否展示文件列表',
    },
    withCredentials: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '上传请求时是否携带 cookie',
    },
  }),
  events: {
    onChange: {
      description: '上传文件改变时的状态',
      params: [{ name: 'info', type: 'UploadChangeParam' }],
    },
    onPreview: {
      description: '点击文件链接或预览图标时的回调',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onRemove: {
      description: '点击移除文件时的回调',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onDrop: {
      description: '拖拽文件时的回调',
      params: [{ name: 'event', type: 'DragEvent' }],
    },
  },
  slots: {},
  children: {
    type: 'node',
    description: '上传按钮',
  },
};

// Upload.Dragger
export const uploadDraggerContract: ComponentContract = {
  componentType: 'Upload.Dragger',
  runtimeType: 'antd.Upload.Dragger',
  category: 'data-entry',
  icon: 'UploadCloud',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    accept: {
      type: 'string',
      allowExpression: true,
      description: '接受上传的文件类型',
    },
    action: {
      type: 'string',
      allowExpression: true,
      description: '上传的地址',
    },
    beforeUpload: {
      type: 'function',
      description: '上传文件之前的钩子',
    },
    data: {
      type: 'any',
      allowExpression: true,
      description: '上传所需额外参数',
    },
    defaultFileList: {
      type: 'array',
      description: '默认已经上传的文件列表',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
    },
    fileList: {
      type: 'array',
      allowExpression: true,
      description: '已经上传的文件列表',
    },
    headers: {
      type: 'object',
      allowExpression: true,
      description: '设置上传的请求头部',
    },
    listType: {
      type: 'enum',
      enum: ['text', 'picture', 'picture-card'],
      default: 'text',
      allowExpression: true,
      description: '上传列表的内建样式',
    },
    maxCount: {
      type: 'number',
      allowExpression: true,
      description: '限制上传数量',
    },
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否支持多选文件',
    },
    name: {
      type: 'string',
      default: 'file',
      allowExpression: true,
      description: '发到后台的文件参数名',
    },
    progress: {
      type: 'object',
      allowExpression: true,
      description: '进度条相关配置',
    },
    showUploadList: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '是否展示文件列表',
    },
    withCredentials: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '上传请求时是否携带 cookie',
    },
  }),
  events: {
    onChange: {
      description: '上传文件改变时的状态',
      params: [{ name: 'info', type: 'UploadChangeParam' }],
    },
    onPreview: {
      description: '点击文件链接或预览图标时的回调',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onRemove: {
      description: '点击移除文件时的回调',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onDrop: {
      description: '拖拽文件时的回调',
      params: [{ name: 'event', type: 'DragEvent' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: '拖拽区域内容',
  },
};

// FileUpload - Locode backend-integrated upload component
export const fileUploadContract: ComponentContract = {
  componentType: 'FileUpload',
  runtimeType: 'locode.FileUpload',
  category: 'data-entry',
  icon: 'Upload',
  version: COMPONENT_CONTRACT_V1_VERSION,
  usageScenario: '需要对接后台文件接口、保存 fileId 并回显文件信息的表单上传字段',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Settings', defaultOpen: true },
    { key: 'storage', label: '存储', category: 'data', icon: 'Folder' },
    { key: 'upload', label: '上传', category: 'interaction', icon: 'Upload' },
    { key: 'display', label: '显示', category: 'style', icon: 'Image' },
    { key: 'advanced', label: '高级', category: 'advanced', icon: 'SlidersHorizontal' },
  ],
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '当前文件 ID，单文件为 string，多文件为 string[]',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'any',
      allowExpression: true,
      description: '默认文件 ID',
      setterGroup: 'basic',
    },
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否支持多选文件',
      setterGroup: 'basic',
    },
    maxCount: {
      type: 'number',
      default: 1,
      allowExpression: true,
      description: '最大文件数量',
      setterGroup: 'basic',
    },
    accept: {
      type: 'string',
      allowExpression: true,
      description: '接受上传的文件类型',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'basic',
    },
    libraryId: {
      type: 'string',
      allowExpression: true,
      setter: 'text',
      description: '文件库 ID；留空时使用当前应用 applicationId',
      setterGroup: 'storage',
    },
    folderPath: {
      type: 'string',
      default: 'static',
      allowExpression: true,
      setter: 'text',
      description: '文件夹路径；后台 fetchFileInfoFromRequest 读取 folderPath',
      setterGroup: 'storage',
    },
    applicationId: {
      type: 'string',
      allowExpression: true,
      setter: 'text',
      description: '应用 ID；留空时使用运行时当前应用',
      setterGroup: 'storage',
    },
    topUnit: {
      type: 'string',
      allowExpression: true,
      setter: 'text',
      description: '无应用宿主时的上传租户。应用内上传使用应用所属租户，跨应用上传由目标文件库确定租户。',
      setterGroup: 'storage',
    },
    uploadMode: {
      type: 'enum',
      enum: ['whole', 'resumable'],
      default: 'whole',
      allowExpression: true,
      description: '上传模式：whole 普通上传，resumable 断点续传并支持秒传',
      setterGroup: 'upload',
    },
    chunkSize: {
      type: 'number',
      default: 10485760,
      allowExpression: true,
      description: '断点续传分片大小，单位字节',
      setterGroup: 'upload',
      dependsOn: { field: 'uploadMode', op: 'eq', value: 'resumable' },
    },
    deleteOnRemove: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description:
        '移除列表项时是否调用后台删除文件接口；默认只解除表单关联，controlled 模式始终不删除存储文件',
      setterGroup: 'upload',
      dependsOn: { field: 'fileAccessMode', op: 'eq', value: 'native' },
    },
    fileAccessMode: {
      type: 'enum',
      enum: ['native', 'controlled'],
      default: 'native',
      allowExpression: true,
      description:
        '文件访问模式；controlled 由页面提供文件名并处理预览、下载，不请求原生文件信息或生成原生链接',
      setterGroup: 'storage',
    },
    fileInfos: {
      type: 'array',
      allowExpression: true,
      setter: 'json',
      description:
        '受控回显文件清单 [{fileId,fileName}]，仅显示 value 包含的 ID，不接受文件地址或授予文件权限',
      setterGroup: 'display',
      dependsOn: { field: 'fileAccessMode', op: 'eq', value: 'controlled' },
    },
    listType: {
      type: 'enum',
      enum: ['text', 'picture', 'picture-card'],
      default: 'text',
      allowExpression: true,
      description: 'AntD Upload 列表样式',
      setterGroup: 'display',
    },
    buttonText: {
      type: 'any',
      default: '上传',
      allowExpression: true,
      setter: 'text',
      description: '上传按钮文字',
      setterGroup: 'display',
    },
    showUploadList: {
      type: 'any',
      default: true,
      allowExpression: true,
      setter: 'json',
      description: '是否展示上传列表或列表配置',
      setterGroup: 'display',
    },
    apiPrefix: {
      type: 'string',
      allowExpression: true,
      setter: 'text',
      description: '文件 API 前缀；留空时使用当前 Locode API 前缀',
      setterGroup: 'advanced',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '自定义类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      allowExpression: true,
      setter: { type: 'object', layout: 'compactObject' },
      description: '自定义样式',
      setterGroup: 'advanced',
    },
  }),
  events: {
    onChange: {
      description: '文件 ID 值变化时触发',
      params: [{ name: 'value', type: 'string | string[]' }],
    },
    onPreview: {
      description: '点击文件链接或预览图标时触发',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onDownload: {
      description:
        '点击下载时触发；controlled 模式只触发此事件，由页面调用有权限校验的业务下载接口',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
    onRemove: {
      description: '点击移除文件时触发',
      params: [{ name: 'file', type: 'UploadFile' }],
    },
  },
  slots: {},
  children: {
    type: 'node',
    description: '自定义上传按钮',
  },
};
