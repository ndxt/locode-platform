export const resourceRuleColumn = [
  { title: 'ID', dataIndex: 'ruleId', width: 150 },
  { title: '名称', dataIndex: 'ruleName', width: 150 },
  { title: '类别', dataIndex: 'ruleTypeText', width: 110, align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const applicationRuleColumn = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleTypeText', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
]