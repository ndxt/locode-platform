export const FORMULA_QUICK_VARIABLES = [
  {
    key: 'L',
    label: '上一节点',
    tone: 'blue',
    description: 'L：表示上一次运行到本节点的用户或者机构',
  },
  {
    key: 'P',
    label: '前一节点',
    tone: 'green',
    description: 'P：表示前面一个节点的用户或者机构',
  },
  {
    key: 'C',
    label: '发起人',
    tone: 'orange',
    description: 'C：表示参数指定的（提交的）人或者机构',
  },
  {
    key: 'F',
    label: '本节点机构',
    tone: 'purple',
    description: 'F：表示流程的户和机构',
  },
  {
    key: 'N',
    label: '本节点计算结果',
    tone: 'cyan',
    description: 'N：表示节点机构表达式计算的结果',
  },
] as const;

export const FORMULA_SYNTAX_ROWS = [
  { syntax: 'itemExp', description: '支持或(|)、与(&)、非(!)组合表达式' },
  { syntax: 'D(机构表达式)', description: '根据机构代码过滤' },
  { syntax: 'P(机构表达式)', description: '根据主要机构代码过滤' },
  { syntax: 'DT("角色代码常量")', description: '根据机构类型过滤，可传多个常量' },
  { syntax: 'DL("角色代码常量")', description: '根据机构标签过滤，可传多个常量' },
  { syntax: 'GW("角色代码常量")', description: '根据岗位过滤，可传多个常量' },
  { syntax: 'XZ("角色代码常量")', description: '根据行政职务过滤，可传多个常量' },
  { syntax: 'R(U) / R(U-) / R(U--)', description: '根据行政职务等级过滤' },
  { syntax: 'U(用户变量 | "用户代码")', description: '根据用户代码过滤，可传变量或常量' },
  { syntax: 'UT("用户类型常量")', description: '根据用户类型过滤，可传多个常量' },
  { syntax: 'UL("用户标记常量")', description: '根据用户标记过滤，可传多个常量' },
  { syntax: 'RO("系统角色代码常量")', description: '根据用户角色过滤，可传多个常量' },
] as const;
