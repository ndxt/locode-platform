export type BadgeKind = 'verified' | 'inferred' | 'stale' | 'broken';

export const BADGE_TEXT: Record<BadgeKind, string> = {
  verified: '已确认',
  inferred: '推断',
  stale: 'stale',
  broken: 'broken',
};

export interface OntologyObjectMock {
  id: string;
  cn: string;
  en: string;
  badge: BadgeKind;
  group: string;
  keyMeta: string;
  position: { x: number; y: number };
  props: Array<[name: string, valueType: string, source: string, status: BadgeKind]>;
  actions: Array<[name: string, risk: string, impl: string]>;
  links: Array<[label: string, target: string, cardinality: string, source: string]>;
  source: Array<[label: string, value: string, note: string]>;
}

export interface OntologyGroupMock {
  id: string;
  label: string;
  description: string;
}

// 分组（Group）：一级语义概念，对象/关系/动作单归属；组折叠状态与画布坐标属视图状态，不进语义 diff
export const GROUPS: OntologyGroupMock[] = [
  { id: 'trading', label: '核心交易', description: '下单、明细、审批履约链路' },
  { id: 'master', label: '基础数据', description: '客户、产品等主数据对象' },
];

// M0.1 演示数据（订单中心模块，非真实数据）
export const OBJECTS: Record<string, OntologyObjectMock> = {
  customer: {
    id: 'customer',
    cn: '客户',
    en: 'Customer',
    badge: 'verified',
    group: 'master',
    keyMeta: '键 customerNo · 4 属性 · 1 动作',
    position: { x: 40, y: 190 },
    props: [
      ['customerNo', 'String(32)', 'f_customer.CUSTOMER_NO', 'verified'],
      ['name', 'String(100)', 'f_customer.NAME', 'verified'],
      ['level', '枚举 普通/银卡/金卡', 'f_customer.LEVEL', 'verified'],
      ['phone', 'String(20) · 脱敏', 'f_customer.PHONE', 'verified'],
    ],
    actions: [['查询客户', 'read', 'opt_api: queryCustomer']],
    links: [['发起 places', '订单 Order', '1 : n', 'meta_relation: r_cust_order']],
    source: [
      ['需求来源', 'requirement.md §2 客户管理', '段落 hash 3d09…a1 · verified'],
      ['主表', 'f_customer', 'hash 9f3a…c2 · verified'],
    ],
  },
  order: {
    id: 'order',
    cn: '订单',
    en: 'Order',
    badge: 'verified',
    group: 'trading',
    keyMeta: '键 orderNo · 6 属性 · 5 动作',
    position: { x: 330, y: 170 },
    props: [
      ['orderNo', 'String(32)', 'f_order.ORDER_NO', 'verified'],
      ['customerNo', 'String(32)', 'f_order.CUSTOMER_NO', 'verified'],
      ['amount', 'Money', 'f_order.AMOUNT', 'verified'],
      ['status', '枚举 · 订单状态', 'f_order.STATUS', 'stale'],
      ['createdAt', 'DateTime', 'f_order.CREATE_TIME', 'verified'],
      ['riskScore', 'Number · 派生', 'function: calcOrderRisk', 'inferred'],
    ],
    actions: [
      ['查询订单', 'read', 'opt_api: queryOrder'],
      ['提交订单', 'reversible-write', 'opt_api: submitOrder'],
      ['取消订单', 'reversible-write', 'opt_api: cancelOrder（broken）'],
      ['审批订单', 'approval', 'flow: flow_order_approve v3'],
      ['计算订单风险', 'read', 'function: calcOrderRisk'],
    ],
    links: [
      ['被发起', '客户 Customer', 'n : 1', 'meta_relation: r_cust_order'],
      ['包含 contains', '订单明细 OrderItem', '1 : n', 'meta_relation: r_order_item'],
      ['触发审批', '审批申请 Approval', '1 : 1', 'LLM 推断 · 置信度 0.78'],
    ],
    source: [
      ['需求来源', 'requirement.md §3 订单流程', '段落 hash 7c21…e9 · verified'],
      ['主表', 'f_order', 'hash 71be…8a · status 列 stale'],
      ['写入 API', 'opt_submit_order', '版本 v5 · verified'],
      ['审批流程', 'flow_order_approve', 'v3 已发布 · verified'],
      ['页面投影', 'page_order_list', '草稿 · 生成预览'],
    ],
  },
  orderItem: {
    id: 'orderItem',
    cn: '订单明细',
    en: 'OrderItem',
    badge: 'inferred',
    group: 'trading',
    keyMeta: '键 itemId · 4 属性 · 0 动作',
    position: { x: 640, y: 320 },
    props: [
      ['itemId', 'String(32)', 'f_order_item.ITEM_ID', 'inferred'],
      ['orderNo', 'String(32)', 'f_order_item.ORDER_NO', 'inferred'],
      ['sku', 'String(32)', 'f_order_item.SKU', 'inferred'],
      ['quantity', 'Integer', 'f_order_item.QUANTITY', 'inferred'],
    ],
    actions: [],
    links: [['引用 references', '产品 Product', 'n : 1', 'meta_relation: r_item_product']],
    source: [
      ['需求来源', 'requirement.md §4 产品与明细', '段落 hash b5f2…44 · inferred'],
      ['主表', 'f_order_item', 'hash 04cd…77 · inferred'],
      ['假设', '从订单拆分明细行', '置信度 0.86 · 待确认'],
    ],
  },
  product: {
    id: 'product',
    cn: '产品',
    en: 'Product',
    badge: 'verified',
    group: 'master',
    keyMeta: '键 sku · 5 属性 · 1 动作',
    position: { x: 640, y: 60 },
    props: [
      ['sku', 'String(32)', 'f_product.SKU', 'verified'],
      ['name', 'String(100)', 'f_product.NAME', 'verified'],
      ['price', 'Money', 'f_product.PRICE', 'verified'],
      ['category', 'String(50)', 'f_product.CATEGORY', 'verified'],
      ['onSale', 'Boolean', 'f_product.ON_SALE', 'verified'],
    ],
    actions: [['查询产品', 'read', 'opt_api: queryProduct']],
    links: [['被引用', '订单明细 OrderItem', '1 : n', 'meta_relation: r_item_product']],
    source: [['主表', 'f_product', 'hash aa10…9e · verified']],
  },
  approval: {
    id: 'approval',
    cn: '审批申请',
    en: 'Approval',
    badge: 'inferred',
    group: 'trading',
    keyMeta: '键 approvalNo · 5 属性 · 2 动作 · 生命周期',
    position: { x: 330, y: 410 },
    props: [
      ['approvalNo', 'String(32)', 'f_approval.APPROVAL_NO', 'inferred'],
      ['orderNo', 'String(32)', 'f_approval.ORDER_NO', 'inferred'],
      ['state', '枚举 · 审批状态', 'f_approval.STATE', 'inferred'],
      ['approver', 'String(32)', 'f_approval.APPROVER', 'inferred'],
      ['comment', 'String(500)', 'f_approval.COMMENT', 'inferred'],
    ],
    actions: [
      ['审批通过', 'approval', 'flow node: approve_pass'],
      ['审批驳回', 'approval', 'flow node: approve_reject'],
    ],
    links: [['关联订单', '订单 Order', '1 : 1', 'LLM 推断 · 置信度 0.78']],
    source: [
      ['需求来源', 'requirement.md §3 订单流程', '段落 hash 7c21…e9 · inferred'],
      ['主表', 'f_approval', 'hash 33f0…b1 · inferred'],
      ['生命周期', '审批状态机', '草稿 → 待审批 → 已通过/已驳回'],
    ],
  },
};

export interface CanvasEdgeMock {
  id: string;
  source: string;
  target: string;
  label: string;
}

export const CANVAS_EDGES: CanvasEdgeMock[] = [
  { id: 'e-cust-order', source: 'customer', target: 'order', label: '发起 1:n' },
  { id: 'e-order-item', source: 'order', target: 'orderItem', label: '包含 1:n' },
  { id: 'e-item-product', source: 'orderItem', target: 'product', label: '引用 n:1' },
  { id: 'e-order-appr', source: 'order', target: 'approval', label: '触发审批 1:1' },
];

export interface DiagnosticMock {
  severity: 'err' | 'warn' | 'info';
  code: string;
  path: string;
  message: string;
  actionLabel?: string;
}

export const DIAGNOSTICS: DiagnosticMock[] = [
  {
    severity: 'err',
    code: 'ONT-REF-201',
    path: 'actions.cancelOrder.implementation',
    message: '引用的 API opt_cancel_order 已删除（broken）',
    actionLabel: '跳转',
  },
  {
    severity: 'err',
    code: 'ONT-SEM-023',
    path: 'objects.orderItem',
    message: '缺少稳定业务键（对象必须声明 id 属性）',
    actionLabel: '自动修复',
  },
  {
    severity: 'warn',
    code: 'ONT-BIND-110',
    path: 'objects.order.properties.status',
    message: '来源 f_order.STATUS 类型已变更（stale）',
    actionLabel: '查看差异',
  },
  {
    severity: 'warn',
    code: 'ONT-SEM-102',
    path: 'objects.orderItem',
    message: '未被任何动作或投影引用（纸上建模预警）',
  },
  {
    severity: 'warn',
    code: 'ONT-POL-031',
    path: 'actions.approveOrder',
    message: 'approval 级动作缺少确认令牌配置',
  },
  {
    severity: 'info',
    code: 'ONT-NAME-001',
    path: 'links.contains',
    message: '建议补充中文描述',
  },
];

export interface TableStructMock {
  table: string;
  comment: string;
  included: boolean;
  primaryKey: string;
  columns: Array<[name: string, type: string, comment: string]>;
}

// 逆向建模向导的表结构演示数据（来自 f_meta_table / f_meta_column 元数据）
export const TABLE_STRUCTS: TableStructMock[] = [
  {
    table: 'f_customer',
    comment: '客户表',
    included: true,
    primaryKey: 'CUSTOMER_NO',
    columns: [
      ['CUSTOMER_NO', 'varchar(32)', '客户编号'],
      ['NAME', 'varchar(100)', '客户名称'],
      ['LEVEL', 'varchar(16)', '客户等级'],
      ['PHONE', 'varchar(20)', '联系电话（脱敏）'],
    ],
  },
  {
    table: 'f_order',
    comment: '订单表',
    included: true,
    primaryKey: 'ORDER_NO',
    columns: [
      ['ORDER_NO', 'varchar(32)', '订单号'],
      ['CUSTOMER_NO', 'varchar(32)', '客户编号'],
      ['AMOUNT', 'decimal(12,2)', '订单金额'],
      ['STATUS', 'varchar(16)', '订单状态'],
      ['CREATE_TIME', 'datetime', '下单时间'],
    ],
  },
  {
    table: 'f_order_item',
    comment: '订单明细表',
    included: true,
    primaryKey: 'ITEM_ID',
    columns: [
      ['ITEM_ID', 'varchar(32)', '明细ID'],
      ['ORDER_NO', 'varchar(32)', '订单号'],
      ['SKU', 'varchar(32)', '产品SKU'],
      ['QUANTITY', 'int', '数量'],
    ],
  },
  {
    table: 'f_product',
    comment: '产品表',
    included: true,
    primaryKey: 'SKU',
    columns: [
      ['SKU', 'varchar(32)', '产品SKU'],
      ['NAME', 'varchar(100)', '产品名称'],
      ['PRICE', 'decimal(10,2)', '单价'],
      ['CATEGORY', 'varchar(50)', '分类'],
      ['ON_SALE', 'char(1)', '是否上架'],
    ],
  },
  {
    table: 'f_approval',
    comment: '审批申请表',
    included: true,
    primaryKey: 'APPROVAL_NO',
    columns: [
      ['APPROVAL_NO', 'varchar(32)', '审批单号'],
      ['ORDER_NO', 'varchar(32)', '订单号'],
      ['STATE', 'varchar(16)', '审批状态'],
      ['APPROVER', 'varchar(32)', '审批人'],
      ['COMMENT', 'varchar(500)', '审批意见'],
    ],
  },
  {
    table: 'f_order_log',
    comment: '订单日志（已排除）',
    included: false,
    primaryKey: 'LOG_ID',
    columns: [
      ['LOG_ID', 'varchar(32)', '日志ID'],
      ['ORDER_NO', 'varchar(32)', '订单号'],
      ['ACTION', 'varchar(32)', '操作'],
    ],
  },
];
