import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ContractProp,
  type ComponentContract,
} from '../../../types/contract';
import { paginationShape } from '../navigation/navigation';

const tableSortDirections = ['ascend', 'descend'];
const tableResponsiveBreakpoints = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];
const tablePaginationPlacementOptions = [
  { value: 'topStart', label: '左', groupLabel: '上方' },
  { value: 'topCenter', label: '中', groupLabel: '上方' },
  { value: 'topEnd', label: '右', groupLabel: '上方' },
  { value: 'bottomStart', label: '左', groupLabel: '下方' },
  { value: 'bottomCenter', label: '中', groupLabel: '下方' },
  { value: 'bottomEnd', label: '右', groupLabel: '下方' },
  { value: 'none', label: 'none', groupLabel: '不显示' },
];

export const tableScrollShape: Record<string, ContractProp> = {
  x: {
    type: 'any',
    allowExpression: true,
    description: '横向滚动宽度，支持数字、百分比或 max-content',
  },
  y: {
    type: 'any',
    allowExpression: true,
    description: '纵向滚动高度',
  },
  scrollToFirstRowOnChange: {
    type: 'boolean',
    allowExpression: true,
    description: '分页、排序、筛选变化后是否滚动到首行',
  },
};

export const tableStickyShape: Record<string, ContractProp> = {
  offsetHeader: {
    type: 'number',
    allowExpression: true,
    description: '固定表头距离顶部偏移',
  },
  offsetScroll: {
    type: 'number',
    allowExpression: true,
    description: '固定滚动条距离底部偏移',
  },
  getContainer: {
    type: 'function',
    description: '设置 sticky 滚动条挂载容器',
    setter: 'textarea',
  },
};

export const tableExpandableShape: Record<string, ContractProp> = {
  childrenColumnName: {
    type: 'string',
    default: 'children',
    allowExpression: true,
    description: '树形数据子节点字段名',
  },
  columnWidth: {
    type: 'any',
    allowExpression: true,
    description: '展开列宽度',
  },
  expandedRowKeys: {
    type: 'array',
    allowExpression: true,
    description: '展开行的 key 数组',
    setter: 'textarea',
  },
  defaultExpandedRowKeys: {
    type: 'array',
    allowExpression: true,
    description: '默认展开行的 key 数组',
    setter: 'textarea',
  },
  expandRowByClick: {
    type: 'boolean',
    default: false,
    allowExpression: true,
    description: '点击行时是否展开',
  },
  fixed: {
    type: 'enum',
    enum: [true, 'left', 'right'],
    allowExpression: true,
    description: '展开图标列是否固定',
  },
  indentSize: {
    type: 'number',
    allowExpression: true,
    description: '树形数据缩进宽度',
  },
  showExpandColumn: {
    type: 'boolean',
    default: true,
    allowExpression: true,
    description: '是否展示展开列',
  },
  columnTitle: {
    type: 'any',
    allowExpression: true,
    description: '展开列标题',
    setter: 'textarea',
  },
  expandedRowClassName: {
    type: 'function',
    description: '展开行 className 函数',
    setter: 'textarea',
  },
  expandedRowRender: {
    type: 'function',
    description: '展开行渲染函数',
    setter: 'textarea',
  },
  expandIcon: {
    type: 'function',
    description: '自定义展开图标',
    setter: 'textarea',
  },
  rowExpandable: {
    type: 'function',
    description: '是否允许行展开',
    setter: 'textarea',
  },
};

export const rowSelectionShape: Record<string, ContractProp> = {
  align: {
    type: 'enum',
    enum: [
      { value: 'left', label: '左' },
      { value: 'center', label: '中' },
      { value: 'right', label: '右' },
    ],
  },
  type: {
    type: 'enum',
    enum: [
      { value: 'checkbox', label: '多选' },
      { value: 'radio', label: '单选' },
    ],
  },
  selectedRowKeys: {
    type: 'array',
    allowExpression: true,
  },
  defaultSelectedRowKeys: {
    type: 'array',
    allowExpression: true,
  },
  preserveSelectedRowKeys: {
    type: 'boolean',
    allowExpression: true,
  },
  checkStrictly: {
    type: 'boolean',
    allowExpression: true,
  },
  columnWidth: {
    type: 'number',
    allowExpression: true,
  },
  columnTitle: {
    type: 'any',
    allowExpression: true,
  },
  fixed: {
    type: 'boolean',
    allowExpression: true,
  },
  getCheckboxProps: {
    type: 'any',
    allowExpression: true,
  },
  getTitleCheckboxProps: {
    type: 'any',
    allowExpression: true,
  },
  hideSelectAll: {
    type: 'boolean',
    allowExpression: true,
  },
  renderCell: {
    type: 'any',
    allowExpression: true,
  },
  selections: {
    type: 'any',
    allowExpression: true,
  },
  onCell: {
    type: 'any',
    allowExpression: true,
  },
};

export const tableContract: ComponentContract = {
  componentType: 'Table',
  runtimeType: 'antd.Table',
  category: 'data-display',
  icon: 'Table',
  usageScenario: '展示多行结构化数据列表，支持分页、排序、筛选',
  version: COMPONENT_CONTRACT_V1_VERSION,
  setterGroups: [
    {
      key: 'basic',
      label: '基础',
      category: 'data',
      icon: 'Box',
      defaultOpen: true,
      order: 10,
    },
    {
      key: 'columns',
      label: '列设置',
      category: 'data',
      icon: 'Columns3',
      order: 20,
    },
    {
      key: 'pagination',
      label: '分页',
      category: 'interaction',
      icon: 'ArrowRight',
      order: 30,
    },
    {
      key: 'rowSelection',
      label: '行选择',
      category: 'interaction',
      icon: 'MousePointer2',
      order: 35,
    },
    {
      key: 'visual',
      label: '视觉样式',
      category: 'style',
      icon: 'Palette',
      order: 40,
    },
    {
      key: 'sortingScroll',
      label: '排序与滚动',
      category: 'interaction',
      icon: 'ArrowUpDown',
      order: 50,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 60,
    },
  ],
  props: defineContractProps({
    rowKey: {
      type: 'any',
      allowExpression: true,
      description: '行主键，支持字符串字段名或函数',
      setterGroup: 'basic',
    },
    dataSource: {
      type: 'array',
      allowExpression: true,
      description: '表格数据数组，每一项对应一行记录；建议配合 rowKey 指定稳定主键。',
      setterGroup: 'basic',
    },
    columns: {
      type: 'array',
      allowExpression: true,
      description: '表格列配置，定义每列的标题、字段、宽度、对齐等常用行为。',
      setterGroup: 'columns',
      setter: {
        type: 'objectList',
        layout: 'compactList',
        rowTitleKey: 'title',
        rowKeyField: 'field',
        sortable: true,
        confirmDelete: true,
        unwrapInSingleGroup: true,
        addLabel: '新增列',
        emptyLabel: '暂无列，点击新增创建。',
        rowTemplate: { title: '列', field: 'field' },
        columns: [
          {
            key: 'title',
            label: '标题',
            prop: { type: 'string', default: '', description: '列标题显示内容。' },
          },
          {
            key: 'field',
            label: '字段',
            prop: {
              type: 'string',
              default: '',
              description: '绑定数据字段，普通数据列编辑后写入 dataIndex。',
            },
          },
          {
            key: 'width',
            label: '宽度',
            placement: 'advanced',
            summary: { prefix: 'w:' },
            prop: { type: 'any', description: '列宽，支持数字或字符串宽度。' },
          },
          {
            key: 'minWidth',
            label: '最小宽度',
            placement: 'advanced',
            summary: { prefix: 'min:' },
            prop: {
              type: 'number',
              allowExpression: true,
              description: '列最小宽度，仅在 tableLayout 为 auto 时生效。',
            },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              description: '列内容对齐方式。',
              enum: [
                { value: 'left', label: '左' },
                { value: 'center', label: '中' },
                { value: 'right', label: '右' },
              ],
            },
          },
          {
            key: 'fixed',
            label: '固定',
            placement: 'advanced',
            summary: { prefix: 'fixed:' },
            prop: {
              type: 'enum',
              description: '固定列到左侧或右侧。',
              enum: [
                { value: 'left', label: '左' },
                { value: 'right', label: '右' },
              ],
              allowExpression: true,
            },
          },
          {
            key: 'hidden',
            label: '隐藏',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否隐藏该列。',
            },
          },
          {
            key: 'ellipsis',
            label: '省略',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '内容过长时是否省略。',
            },
          },
        ],
      },
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '控制表格加载状态，可绑定布尔变量展示加载中效果。',
      setterGroup: 'basic',
      setter: 'expression',
    },
    bordered: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否展示表格外边框和列边框。',
      setterGroup: 'visual',
    },
    size: {
      type: 'enum',
      enum: [
        { value: 'small', label: '小' },
        { value: 'middle', label: '中' },
        { value: 'large', label: '大' },
      ],
      allowExpression: true,
      description: '表格尺寸，影响单元格间距和整体密度。',
      setterGroup: 'visual',
    },
    showHeader: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否显示表头',
      setterGroup: 'visual',
    },
    rowHoverable: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否启用行 hover 效果',
      setterGroup: 'visual',
    },
    tableLayout: {
      type: 'enum',
      enum: [
        { value: 'auto', label: '自动' },
        { value: 'fixed', label: '固定' },
      ],
      allowExpression: true,
      description: '表格元素的 table-layout 属性',
      setterGroup: 'visual',
    },
    virtual: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否启用虚拟滚动',
      setterGroup: 'sortingScroll',
    },
    sortDirections: {
      type: 'array',
      default: tableSortDirections,
      enum: tableSortDirections,
      allowExpression: true,
      description: '支持的排序方向',
      setterGroup: 'sortingScroll',
      setter: { type: 'enumList' },
    },
    showSorterTooltip: {
      type: 'any',
      allowExpression: true,
      description: '表头排序 tooltip 配置',
      setterGroup: 'sortingScroll',
      setter: 'textarea',
    },
    scroll: {
      type: 'object',
      allowExpression: true,
      shape: tableScrollShape,
      description: '配置表格滚动区域，可设置横向或纵向滚动尺寸。',
      setterGroup: 'sortingScroll',
      setter: {
        type: 'object',
        layout: 'compactObject',
        inlineAdvanced: true,
        columns: [
          {
            key: 'x',
            label: '横向滚动',
            prop: {
              type: 'any',
              allowExpression: true,
              description: '设置横向滚动宽度，可使用像素值、百分比、true 或 max-content。',
            },
            summary: { prefix: 'x:' },
          },
          {
            key: 'y',
            label: '纵向滚动',
            prop: {
              type: 'any',
              allowExpression: true,
              description: '设置纵向滚动高度，超过该高度后表体纵向滚动。',
            },
            summary: { prefix: 'y:' },
          },
          {
            key: 'scrollToFirstRowOnChange',
            label: '变化回首行',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '分页、排序或筛选变化后是否自动滚动到表格顶部。',
            },
          },
        ],
      },
    },
    sticky: {
      type: 'any',
      allowExpression: true,
      shape: tableStickyShape,
      description: '设置粘性表头和滚动条，可配置顶部或滚动条偏移。',
      setterGroup: 'advanced',
      oneOf: [
        {
          type: 'boolean',
        },
        {
          type: 'object',
          shape: tableStickyShape,
        },
      ],
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: {},
        inlineAdvanced: true,
        columns: [
          {
            key: 'offsetHeader',
            label: '表头偏移',
            prop: {
              type: 'number',
              allowExpression: true,
              description: '粘性表头距离容器顶部的偏移量。',
            },
            summary: { prefix: 'head:' },
          },
          {
            key: 'offsetScroll',
            label: '滚动条偏移',
            prop: {
              type: 'number',
              allowExpression: true,
              description: '粘性滚动条距离容器底部的偏移量。',
            },
            summary: { prefix: 'scroll:' },
          },
          {
            key: 'getContainer',
            label: '容器函数',
            placement: 'advanced',
            prop: {
              type: 'function',
              setter: 'textarea',
              description: '返回粘性定位参考容器的函数。',
            },
          },
        ],
      },
    },
    expandable: {
      type: 'object',
      allowExpression: true,
      shape: tableExpandableShape,
      description: '配置展开行或树形数据的展示行为。',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: {},
        inlineAdvanced: true,
        columns: [
          {
            key: 'childrenColumnName',
            label: '子节点字段',
            prop: {
              type: 'string',
              default: 'children',
              allowExpression: true,
              description: '树形数据中子节点数组使用的字段名。',
            },
            summary: { hideDefault: true },
          },
          {
            key: 'columnWidth',
            label: '展开列宽',
            prop: {
              type: 'any',
              allowExpression: true,
              description: '展开图标列的宽度。',
            },
            summary: { prefix: 'w:' },
          },
          {
            key: 'expandedRowKeys',
            label: '展开键',
            prop: {
              type: 'array',
              allowExpression: true,
              setter: 'textarea',
              description: '受控展开行 key 数组，需要由状态或外部逻辑维护。',
            },
            summary: true,
          },
          {
            key: 'expandRowByClick',
            label: '点击行展开',
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否允许点击整行来展开或收起。',
            },
            summary: { hideDefault: true },
          },
          {
            key: 'defaultExpandedRowKeys',
            label: '默认展开键',
            placement: 'advanced',
            prop: {
              type: 'array',
              allowExpression: true,
              setter: 'textarea',
              description: '初始默认展开的行 key 数组。',
            },
          },
          {
            key: 'fixed',
            label: '固定展开列',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: [true, 'left', 'right'],
              allowExpression: true,
              description: '控制展开图标列是否固定，以及固定方向。',
            },
          },
          {
            key: 'indentSize',
            label: '缩进宽度',
            placement: 'advanced',
            summary: { prefix: 'indent:' },
            prop: {
              type: 'number',
              allowExpression: true,
              description: '树形数据每层缩进宽度，单位为 px。',
            },
          },
          {
            key: 'showExpandColumn',
            label: '显示展开列',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: true,
              allowExpression: true,
              description: '是否显示展开图标列。',
            },
          },
          {
            key: 'columnTitle',
            label: '展开列标题',
            placement: 'advanced',
            prop: {
              type: 'any',
              allowExpression: true,
              setter: 'textarea',
              description: '自定义展开图标列表头内容。',
            },
          },
          {
            key: 'expandedRowClassName',
            label: '展开行类名',
            placement: 'advanced',
            prop: {
              type: 'function',
              setter: 'textarea',
              description: '返回展开行 className 的函数。',
            },
          },
          {
            key: 'expandedRowRender',
            label: '展开行渲染',
            placement: 'advanced',
            prop: {
              type: 'function',
              setter: 'textarea',
              description: '渲染展开行额外内容的函数。',
            },
          },
          {
            key: 'expandIcon',
            label: '展开图标',
            placement: 'advanced',
            prop: {
              type: 'function',
              setter: 'textarea',
              description: '自定义展开图标渲染函数。',
            },
          },
          {
            key: 'rowExpandable',
            label: '允许展开',
            placement: 'advanced',
            prop: {
              type: 'function',
              setter: 'textarea',
              description: '判断某一行是否允许展开的函数。',
            },
          },
        ],
      },
    },
    pagination: {
      type: 'any',
      allowExpression: true,
      shape: paginationShape,
      description: '配置分页器；设为 false 时不展示分页并禁用分页行为。',
      setterGroup: 'pagination',
      oneOf: [
        {
          type: 'boolean',
          enum: [false],
        },
        {
          type: 'object',
          shape: paginationShape,
        },
      ],
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: { current: 1, pageSize: 10 },
        toggleOffValue: false,
        inlineAdvanced: true,
        unwrapInSingleGroup: true,
        columns: [
          {
            key: 'current',
            label: '当前页',
            prop: {
              type: 'number',
              allowExpression: true,
              description: '当前页码，受控分页时通常绑定状态变量。',
            },
            summary: { prefix: 'p:' },
          },
          {
            key: 'pageSize',
            label: '每页条数',
            prop: {
              type: 'number',
              allowExpression: true,
              description: '每页展示的数据条数。',
            },
            summary: { prefix: 'size:' },
          },
          {
            key: 'total',
            label: '总数',
            prop: {
              type: 'number',
              default: 0,
              allowExpression: true,
              description: '数据总条数，用于计算页数。',
            },
            summary: { prefix: 'total:' },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: [
                { value: 'start', label: '左' },
                { value: 'center', label: '中' },
                { value: 'end', label: '右' },
              ],
              allowExpression: true,
              description: '分页器在表格底部或顶部区域内的对齐方式。',
            },
          },
          {
            key: 'size',
            label: '尺寸',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: [
                { value: 'large', label: '大' },
                { value: 'medium', label: '中' },
                { value: 'small', label: '小' },
              ],
              allowExpression: true,
              description: '分页器尺寸。',
            },
          },
          {
            key: 'placement',
            label: '位置',
            placement: 'advanced',
            summary: { prefix: 'pos:' },
            prop: {
              type: 'array',
              default: ['bottomEnd'],
              enum: tablePaginationPlacementOptions,
              allowExpression: true,
              setter: { type: 'enumList', enumListSelectionMode: 'singlePerGroup' },
              description: '分页器显示位置，可同时配置顶部和底部位置。',
            },
          },
          {
            key: 'showSizeChanger',
            label: '切换条数',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否显示每页条数切换器。',
            },
          },
          {
            key: 'pageSizeOptions',
            label: '条数选项',
            placement: 'advanced',
            prop: {
              type: 'array',
              default: [10, 20, 50, 100],
              allowExpression: true,
              dependsOn: { field: 'showSizeChanger', op: 'ne', value: false },
              resetOnHidden: 'remove',
              setter: 'textarea',
              description: '每页条数切换器中的可选值列表。',
            },
          },
          {
            key: 'showQuickJumper',
            label: '快速跳转',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否显示快速跳页输入。',
            },
          },
          {
            key: 'hideOnSinglePage',
            label: '单页隐藏',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '只有一页数据时是否隐藏分页器。',
            },
          },
          {
            key: 'showLessItems',
            label: '精简页码',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否显示较少的页码按钮，适合窄区域。',
            },
          },
          {
            key: 'showTitle',
            label: '页码提示',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: true,
              allowExpression: true,
              description: '是否显示页码按钮的原生 title 提示。',
            },
          },
          {
            key: 'simple',
            label: '简洁模式',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否启用简洁分页。',
            },
          },
        ],
      },
    },
    rowSelection: {
      type: 'object',
      allowExpression: true,
      shape: rowSelectionShape,
      description: '配置表格行选择功能，支持多选、单选、受控选中和自定义选择列。',
      setterGroup: 'rowSelection',
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: { type: 'checkbox' },
        toggleOffValue: null,
        inlineAdvanced: true,
        unwrapInSingleGroup: true,
        columns: [
          {
            key: 'columnTitle',
            label: '标题',
            prop: {
              type: 'any',
              allowExpression: true,
              setter: 'text',
              description: '自定义选择框列表头内容。',
            },
          },
          {
            key: 'selectedRowKeys',
            label: '选中键',
            prop: {
              type: 'any',
              allowExpression: true,
              setter: 'expression',
              description: '受控选中的行 key 数组，通常绑定到状态变量。',
            },
            summary: true,
          },
          {
            key: 'type',
            label: '类型',
            prop: {
              type: 'enum',
              enum: [
                { value: 'checkbox', label: '多选' },
                { value: 'radio', label: '单选' },
              ],
              default: 'checkbox',
              setter: { type: 'enum', hideDefaultOption: true },
              description: '选择类型，checkbox 为多选，radio 为单选。',
            },
            summary: { hideDefault: true },
          },
          {
            key: 'columnWidth',
            label: '列宽',
            placement: 'advanced',
            summary: { prefix: 'w:' },
            prop: {
              type: 'number',
              default: 32,
              allowExpression: true,
              description: '选择框列的宽度。',
            },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: [
                { value: 'left', label: '左' },
                { value: 'center', label: '中' },
                { value: 'right', label: '右' },
              ],
              default: 'left',
              setter: { type: 'enum', hideDefaultOption: true },
              description: '选择框列内容的对齐方式。',
            },
          },
          {
            key: 'fixed',
            label: '固定',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              allowExpression: true,
              default: false,
              description: '是否把选择框列固定在左侧。',
            },
          },
          {
            key: 'preserveSelectedRowKeys',
            label: '保留选中',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              allowExpression: true,
              default: false,
              description: '数据被移出 dataSource 后是否仍保留已选 key。',
            },
          },
          {
            key: 'checkStrictly',
            label: '严格选择',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              allowExpression: true,
              default: true,
              description: '树形选择时父子节点是否完全独立，不做联动选择。',
            },
          },
          {
            key: 'hideSelectAll',
            label: '隐藏全选',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'boolean',
              allowExpression: true,
              default: false,
              description: '是否隐藏表头全选框和自定义选择项。',
            },
          },
        ],
      },
    },
    classNames: {
      type: 'object',
      allowExpression: true,
      description: 'Table 语义化 DOM className 映射',
      setterGroup: 'advanced',
      setter: 'json',
    },
    styles: {
      type: 'object',
      allowExpression: true,
      description: 'Table 语义化 DOM style 映射',
      setterGroup: 'advanced',
      setter: 'json',
    },
    locale: {
      type: 'object',
      allowExpression: true,
      description: '表格文案配置',
      setterGroup: 'advanced',
      setter: 'json',
    },
    components: {
      type: 'object',
      allowExpression: true,
      description: '覆盖默认表格元素',
      setterGroup: 'advanced',
      setter: 'json',
    },
    title: {
      type: 'function',
      description: '表格标题渲染函数',
      setterGroup: 'advanced',
      setter: 'textarea',
    },
    footer: {
      type: 'function',
      description: '表格尾部渲染函数',
      setterGroup: 'advanced',
      setter: 'textarea',
    },
    summary: {
      type: 'function',
      description: '总结栏渲染函数',
      setterGroup: 'advanced',
      setter: 'textarea',
    },
    rowClassName: {
      type: 'function',
      description: '行 className 函数',
      setterGroup: 'advanced',
      setter: 'textarea',
    },
    getPopupContainer: {
      type: 'function',
      description: '设置表格内浮层渲染父节点',
      setterGroup: 'advanced',
      setter: 'textarea',
    },
    editable: {
      type: 'object',
      allowExpression: true,
      description: '扩展字段：editingKey 等',
      setterGroup: 'advanced',
    },
  }),
  events: {
    onChange: {
      params: [
        { name: 'pagination', type: 'any' },
        { name: 'filters', type: 'any' },
        { name: 'sorter', type: 'any' },
        { name: 'extra', type: 'any' },
      ],
    },
    'rowSelection.onChange': {
      params: [
        { name: 'selectedRowKeys', type: 'any[]' },
        { name: 'selectedRows', type: 'any[]' },
        { name: 'info', type: 'any' },
      ],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};
