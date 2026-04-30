import type {
  DictionaryCatalog,
  DictionaryDetail,
  DictionaryFieldLabels,
  PermissionExpression,
  ValidationRule,
} from './types';

export const DEFAULT_DICTIONARY_FIELD_LABELS: DictionaryFieldLabels = {
  dataCode: '编码',
  dataValue: '名称',
  dataOrder: '排序',
  parentCode: '父级代码',
  extraCode: '附加代码',
  dataDesc: '备注',
  dataStatus: '启用',
};

function padLargeIndex(index: number): string {
  return String(index).padStart(4, '0');
}

function createLargeListDetails(): DictionaryDetail[] {
  return Array.from({ length: 1000 }, (_, index) => {
    const order = index + 1;
    const serial = padLargeIndex(order);
    return {
      id: `detail-large-list-${serial}`,
      dictionaryId: 'dict-large-list',
      dataCode: `LIST_${serial}`,
      dataValue: `列表项 ${serial}`,
      dataOrder: order,
      parentCode: '',
      extraCode: `L${serial}`,
      dataDesc: `列表大数据明细 ${serial}`,
      dataStatus: order % 7 === 0 ? 'disabled' : 'enabled',
    };
  });
}

function createLargeTreeDetails(): DictionaryDetail[] {
  const details: DictionaryDetail[] = [];

  for (let rootIndex = 1; rootIndex <= 20; rootIndex += 1) {
    const rootSerial = String(rootIndex).padStart(2, '0');
    const rootCode = `TREE_R${rootSerial}`;
    details.push({
      id: `detail-large-tree-root-${rootSerial}`,
      dictionaryId: 'dict-large-tree',
      dataCode: rootCode,
      dataValue: `树节点 ${rootSerial}`,
      dataOrder: rootIndex,
      parentCode: '',
      extraCode: `R${rootSerial}`,
      dataDesc: `树形大数据根节点 ${rootSerial}`,
      dataStatus: 'enabled',
    });

    for (let childIndex = 1; childIndex <= 49; childIndex += 1) {
      const childSerial = String(childIndex).padStart(2, '0');
      details.push({
        id: `detail-large-tree-root-${rootSerial}-child-${childSerial}`,
        dictionaryId: 'dict-large-tree',
        dataCode: `${rootCode}_C${childSerial}`,
        dataValue: `树节点 ${rootSerial}-${childSerial}`,
        dataOrder: childIndex,
        parentCode: rootCode,
        extraCode: `C${rootSerial}${childSerial}`,
        dataDesc: `树形大数据子节点 ${rootSerial}-${childSerial}`,
        dataStatus: childIndex % 9 === 0 ? 'disabled' : 'enabled',
      });
    }
  }

  return details;
}

export const INITIAL_DICTIONARIES: DictionaryCatalog[] = [
  {
    id: 'dict-attendance-type',
    catalogCode: 'B_20JZYqS7Kh6IPBNIHloA',
    catalogName: '加班类别',
    catalogType: 'list',
    applicationNames: ['考勤管理', '考勤系统'],
    catalogDesc: '考勤业务中的加班申请类型。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order: 1,
    status: 'enabled',
  },
  {
    id: 'dict-user-status',
    catalogCode: '9ZwY7uT3S-W9H_melwRCkA',
    catalogName: '人员状态',
    catalogType: 'list',
    applicationNames: ['人力资源', '测试-典型用例'],
    catalogDesc: '人员账号和组织关系状态枚举。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS, dataValue: '状态名称' },
    order: 2,
    status: 'enabled',
  },
  {
    id: 'dict-cms-category',
    catalogCode: '37a32d508ea74721b50dfa442b2ec5a4',
    catalogName: '南京智慧水务CMS',
    catalogType: 'tree',
    applicationNames: ['测试导入是否正常', '水务CMS后台'],
    catalogDesc: 'CMS栏目与内容分类树。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS, dataValue: '栏目名称' },
    order: 3,
    status: 'enabled',
  },
  {
    id: 'dict-contract-status',
    catalogCode: '7PJIpix7SSqzZfItOOAFqw',
    catalogName: '合同状态',
    catalogType: 'list',
    applicationNames: ['合同管理', '经营数据'],
    catalogDesc: '合同流转过程状态。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order: 4,
    status: 'enabled',
  },
  {
    id: 'dict-invoice-status',
    catalogCode: '_eAWGbilOxau_Yt0YX9X3g',
    catalogName: '发票状态',
    catalogType: 'list',
    applicationNames: ['合同管理（经营数据）'],
    catalogDesc: '发票开具和核销状态。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order: 5,
    status: 'enabled',
  },
  {
    id: 'dict-fill-status',
    catalogCode: 'AOfh5Jt2T-SrlNxtfwbTog',
    catalogName: '填报状态',
    catalogType: 'list',
    applicationNames: ['CRM商机管理'],
    catalogDesc: '数据填报流程状态。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order: 6,
    status: 'disabled',
  },
  {
    id: 'dict-large-list',
    catalogCode: 'LARGE_LIST_1000',
    catalogName: '大数据列表字典',
    catalogType: 'list',
    applicationNames: ['性能测试'],
    catalogDesc: '用于验证虚拟滚动的 1000 行列表型字典。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order: 7,
    status: 'enabled',
  },
  {
    id: 'dict-large-tree',
    catalogCode: 'LARGE_TREE_1000',
    catalogName: '大数据树形字典',
    catalogType: 'tree',
    applicationNames: ['性能测试'],
    catalogDesc: '用于验证虚拟滚动的 1000 行树形字典。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS, dataValue: '节点名称' },
    order: 8,
    status: 'enabled',
  },
];

export const INITIAL_DICTIONARY_DETAILS: DictionaryDetail[] = [
  {
    id: 'detail-attendance-weekday',
    dictionaryId: 'dict-attendance-type',
    dataCode: 'WORKDAY',
    dataValue: '工作日加班',
    dataOrder: 1,
    parentCode: '',
    extraCode: 'WD',
    dataDesc: '普通工作日延时加班。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-attendance-weekend',
    dictionaryId: 'dict-attendance-type',
    dataCode: 'WEEKEND',
    dataValue: '休息日加班',
    dataOrder: 2,
    parentCode: '',
    extraCode: 'WE',
    dataDesc: '周末或调休日加班。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-attendance-holiday',
    dictionaryId: 'dict-attendance-type',
    dataCode: 'HOLIDAY',
    dataValue: '法定节假日',
    dataOrder: 3,
    parentCode: '',
    extraCode: 'HD',
    dataDesc: '法定节假日加班。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-user-active',
    dictionaryId: 'dict-user-status',
    dataCode: 'ACTIVE',
    dataValue: '在职',
    dataOrder: 1,
    parentCode: '',
    extraCode: 'T',
    dataDesc: '人员可登录并参与业务。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-user-left',
    dictionaryId: 'dict-user-status',
    dataCode: 'LEFT',
    dataValue: '离职',
    dataOrder: 2,
    parentCode: '',
    extraCode: 'F',
    dataDesc: '人员已离职或停用。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-cms-news',
    dictionaryId: 'dict-cms-category',
    dataCode: 'NEWS',
    dataValue: '新闻资讯',
    dataOrder: 1,
    parentCode: '',
    extraCode: 'N',
    dataDesc: '资讯类栏目根节点。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-cms-news-water',
    dictionaryId: 'dict-cms-category',
    dataCode: 'NEWS_WATER',
    dataValue: '水务动态',
    dataOrder: 1,
    parentCode: 'NEWS',
    extraCode: 'NW',
    dataDesc: '水务动态栏目。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-cms-news-policy',
    dictionaryId: 'dict-cms-category',
    dataCode: 'NEWS_POLICY',
    dataValue: '政策公告',
    dataOrder: 2,
    parentCode: 'NEWS',
    extraCode: 'NP',
    dataDesc: '政策公告栏目。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-cms-service',
    dictionaryId: 'dict-cms-category',
    dataCode: 'SERVICE',
    dataValue: '便民服务',
    dataOrder: 2,
    parentCode: '',
    extraCode: 'S',
    dataDesc: '服务类栏目根节点。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-contract-draft',
    dictionaryId: 'dict-contract-status',
    dataCode: 'DRAFT',
    dataValue: '草稿',
    dataOrder: 1,
    parentCode: '',
    extraCode: '',
    dataDesc: '合同尚未提交。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-contract-approved',
    dictionaryId: 'dict-contract-status',
    dataCode: 'APPROVED',
    dataValue: '已审批',
    dataOrder: 2,
    parentCode: '',
    extraCode: '',
    dataDesc: '合同审批通过。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-invoice-open',
    dictionaryId: 'dict-invoice-status',
    dataCode: 'OPEN',
    dataValue: '待开票',
    dataOrder: 1,
    parentCode: '',
    extraCode: '',
    dataDesc: '等待开票处理。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-fill-draft',
    dictionaryId: 'dict-fill-status',
    dataCode: 'DRAFT',
    dataValue: '未填报',
    dataOrder: 1,
    parentCode: '',
    extraCode: '',
    dataDesc: '尚未提交填报数据。',
    dataStatus: 'enabled',
  },
  ...createLargeListDetails(),
  ...createLargeTreeDetails(),
];

export function cloneDictionaries(): DictionaryCatalog[] {
  return INITIAL_DICTIONARIES.map((dictionary) => ({
    ...dictionary,
    applicationNames: [...dictionary.applicationNames],
    fieldLabels: { ...dictionary.fieldLabels },
  }));
}

export function cloneDictionaryDetails(): DictionaryDetail[] {
  return INITIAL_DICTIONARY_DETAILS.map((detail) => ({ ...detail }));
}

export const INITIAL_VALIDATION_RULES: ValidationRule[] = [
  {
    id: 'validation-not-empty',
    ruleId: 'C59wRaGzSTKG6P8vH3kJ2A',
    ruleName: '值不能为空',
    category: '字符串校验',
    expression: '!isEmpty(checkValue)',
    description: '',
    invalidMessage: '值不能为空',
    params: [],
  },
  {
    id: 'validation-time-range',
    ruleId: '56OXSdzqQu2yf8H4JzV2Yw',
    ruleName: '时间范围',
    category: '其他类别',
    expression: 'checkValue > param1 and checkValue < param2',
    description: '',
    invalidMessage: '时间不在允许范围内',
    params: [
      { id: 'validation-time-range-param1', name: 'param1', type: '日期时间型' },
      { id: 'validation-time-range-param2', name: 'param2', type: '日期时间型' },
    ],
  },
  {
    id: 'validation-between',
    ruleId: 'between',
    ruleName: '数值范围',
    category: '数值校验',
    expression: 'checkValue >= param1 and checkValue<=param2',
    description: '数值范围校验',
    invalidMessage: '数值不在允许范围内',
    params: [
      { id: 'validation-between-param1', name: 'param1', type: '双精度浮点型' },
      { id: 'validation-between-param2', name: 'param2', type: '双精度浮点型' },
    ],
  },
  {
    id: 'validation-email',
    ruleId: 'email',
    ruleName: 'email',
    category: '业务类型',
    expression: "regexMatch('^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$', checkValue)",
    description: '',
    invalidMessage: '邮箱格式不正确',
    params: [],
  },
  {
    id: 'validation-id-card',
    ruleId: 'idCard',
    ruleName: '身份证号码',
    category: '业务类型',
    expression: 'checkIdCardNo(checkValue)',
    description: '',
    invalidMessage: '身份证号码格式不正确',
    params: [],
  },
  {
    id: 'validation-in-dictionary',
    ruleId: 'isInDictionary',
    ruleName: '是否在数据字典中',
    category: '数值校验',
    expression: 'inDictionary(checkValue, param1)',
    description: '',
    invalidMessage: '值不在数据字典范围内',
    params: [{ id: 'validation-in-dictionary-param1', name: 'param1', type: '字符串' }],
  },
  {
    id: 'validation-length',
    ruleId: 'length',
    ruleName: '字符串长度范围',
    category: '字符串校验',
    expression: 'strlen(checkValue) > param1 and strlen( checkValue) < param2',
    description: '',
    invalidMessage: '字符串长度不在允许范围内',
    params: [
      { id: 'validation-length-param1', name: 'param1', type: '整型' },
      { id: 'validation-length-param2', name: 'param2', type: '整型' },
    ],
  },
  {
    id: 'validation-match',
    ruleId: 'match',
    ruleName: '通配符匹配',
    category: '字符串校验',
    expression: 'match(param1, checkValue)',
    description: '匹配模式中*/% ?/_ 为通配符',
    invalidMessage: '值不符合通配符匹配规则',
    params: [{ id: 'validation-match-param1', name: 'param1', type: '字符串' }],
  },
  {
    id: 'validation-max',
    ruleId: 'max',
    ruleName: '最大值',
    category: '数值校验',
    expression: 'checkValue <= param1',
    description: '',
    invalidMessage: '值不能大于最大值',
    params: [{ id: 'validation-max-param1', name: 'param1', type: '双精度浮点型' }],
  },
  {
    id: 'validation-min',
    ruleId: 'min',
    ruleName: '最小值',
    category: '数值校验',
    expression: 'checkValue >= param1',
    description: '',
    invalidMessage: '值不能小于最小值',
    params: [{ id: 'validation-min-param1', name: 'param1', type: '双精度浮点型' }],
  },
  {
    id: 'validation-mobile',
    ruleId: 'mobile',
    ruleName: '电话号码',
    category: '业务类型',
    expression:
      "regexMatch('0\\d{2,3}[-]?\\d{7,8}|0\\d{2,3}\\s?\\d{7,8}|1[3-9]\\d{9}', checkValue)",
    description: '固定电话，手机号码都可以',
    invalidMessage: '电话号码格式不正确',
    params: [],
  },
  {
    id: 'validation-not-blank',
    ruleId: 'notBlank',
    ruleName: '不能为空',
    category: '数值校验',
    expression: 'isNotEmpty(checkValue)',
    description: '',
    invalidMessage: '值不能为空',
    params: [],
  },
  {
    id: 'validation-regex-match',
    ruleId: 'regexMatch',
    ruleName: '自定义正则表达式',
    category: '字符串校验',
    expression: 'regexMatch(param1,checkValue)',
    description: '',
    invalidMessage: '值不符合正则表达式',
    params: [{ id: 'validation-regex-match-param1', name: 'param1', type: '字符串' }],
  },
  {
    id: 'validation-telephone',
    ruleId: 'telephone',
    ruleName: '手机号码',
    category: '业务类型',
    expression: "regexMatch('^1[3-9]\\d{9}$', checkValue)",
    description: '',
    invalidMessage: '手机号码格式不正确',
    params: [],
  },
];

export function cloneValidationRules(): ValidationRule[] {
  return INITIAL_VALIDATION_RULES.map((rule) => ({
    ...rule,
    params: rule.params.map((param) => ({ ...param })),
  }));
}

export const INITIAL_PERMISSION_EXPRESSIONS: PermissionExpression[] = [
  {
    id: 'permission-expression-test-dw',
    name: '测试DW',
    expression: "DW('ctm')",
    description: 'ctm',
  },
  {
    id: 'permission-expression-parent-department',
    name: '上级一般部门',
    expression: "D('D4BtpSxJ' -- 'A')",
    description: '',
  },
  {
    id: 'permission-expression-current-department',
    name: '当前部门',
    expression: "D('D4BtpSxJ')",
    description: '',
  },
  {
    id: 'permission-expression-peer-review',
    name: '同行评审',
    expression: 'D(C-1+1)!D(C)',
    description: '',
  },
];

export function clonePermissionExpressions(): PermissionExpression[] {
  return INITIAL_PERMISSION_EXPRESSIONS.map((expression) => ({ ...expression }));
}
