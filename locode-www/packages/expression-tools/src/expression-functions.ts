export interface ExpressionFunctionItem {
  title: string;
  label: string;
  info: string;
  key: string;
}

export interface ExpressionFunctionGroup {
  title: string;
  key: string;
  children: ExpressionFunctionItem[];
}

export const expressionFunctionGroups: ExpressionFunctionGroup[] = [
  {
    title: '数值计算',
    key: '0-1',
    children: [
      { title: '求以10为底的对数（log）', label: 'log', info: '求以10为底的对数', key: '0-1-1' },
      { title: '求自然对数（ln）', label: 'ln', info: '求自然对数', key: '0-1-2' },
      { title: '求正弦（sin）', label: 'sin', info: '求正弦', key: '0-1-3' },
      { title: '求余弦（cos）', label: 'cos', info: '求余弦', key: '0-1-4' },
      { title: '求正切（tan）', label: 'tan', info: '求正切', key: '0-1-5' },
      { title: '求余切（ctan）', label: 'ctan', info: '求余切', key: '0-1-6' },
      {
        title: '指数与幂运算（exp）',
        label: 'exp',
        info: 'exp(x) 返回 e 的 x 次方；exp(a,b) 返回 a 的 b 次方',
        key: '0-1-7',
      },
      { title: '求平方根（sqrt）', label: 'sqrt', info: '求平方根', key: '0-1-8' },
      { title: '四舍五入（round）', label: 'round', info: '四舍五入', key: '0-1-9' },
      {
        title: '求整数部分（integer）',
        label: 'integer',
        info: '求整数部分 integer (12.34)=12 integer (-12.34)=-12',
        key: '0-1-10',
      },
      {
        title: '求小数部分（frac）',
        label: 'frac',
        info: '求小数部分 frac (12.34)=0.34 frac (-12.34)=.34',
        key: '0-1-11',
      },
      {
        title: '求位值（byte）',
        label: 'byte',
        info: '求位值 byte (4321.789,0)=1 byte (4321.789,-2)=8 byte ("4321.789",2)=3',
        key: '0-1-12',
      },
      { title: '转换为数字（toNumber）', label: 'toNumber', info: '转换为数字', key: '0-1-13' },
    ],
  },
  {
    title: '字符串计算',
    key: '0-2',
    children: [
      { title: '字符串大写（upcase）', label: 'upcase', info: '字符串大写', key: '0-2-1' },
      { title: '字符串小写（lowcase）', label: 'lowcase', info: '字符串小写', key: '0-2-2' },
      {
        title: '求字符串子串（substr）',
        label: 'substr',
        info: '求字符串子串 substr ("123456",2,3)="345"',
        key: '0-2-3',
      },
      {
        title: '求字符串长度（strlen）',
        label: 'strlen',
        info: '求字符串长度 strlen ("adffadsd")="8"',
        key: '0-2-4',
      },
      { title: '左侧补充字符串（lpad）', label: 'lpad', info: '左侧补充字符串', key: '0-2-5' },
      { title: '右侧补充字符串（rpad）', label: 'rpad', info: '右侧补充字符串', key: '0-2-6' },
      {
        title: '求子串位置（find）',
        label: 'find',
        info: '求子串位置 find ("123456","34")=2 find ("123456","35")=-1',
        key: '0-2-7',
      },
      {
        title: '求子串个数（frequence）',
        label: 'frequence',
        info: '求子串个数 find ("12345236","23")=2',
        key: '0-2-8',
      },
      {
        title: '转大写数字（capital）',
        label: 'capital',
        info: 'capital (123.45)="壹佰贰拾叁点肆伍" capital (123.45, true)="一二三.四五"',
        key: '0-2-9',
      },
      {
        title: '连接字符串（strcat）',
        label: 'strcat',
        info: '连接字符串 strcat ("12","34","56")="123456"',
        key: '0-2-10',
      },
      {
        title: '匹配（match）',
        label: 'match',
        info: '匹配*?为通配符 match ("a??d","abcd")=1',
        key: '0-2-11',
      },
      {
        title: '正则表达式（regexMatch）',
        label: 'regexMatch',
        info: '正则表达式 regexMatch("^1[3-9]\\\\d(9)$"，"139****0139"）= true',
        key: '0-2-12',
      },
      {
        title: '正则表达式匹配部分（regexMatchValue）',
        label: 'regexMatchValue',
        info: '正则表达式匹配部分 regexMatchValue("a\\\\S","abcdacda2ef") = ["ab", "ac", "a2"]',
        key: '0-2-13',
      },
      { title: '转换为String（toString）', label: 'toString', info: '转换为String', key: '0-2-14' },
    ],
  },
  {
    title: '数组计算',
    key: '0-3',
    children: [
      {
        title: '判断参数是否为空（isEmpty）',
        label: 'isEmpty',
        info: '判断参数是否为空 isempty("")=1',
        key: '0-3-1',
      },
      {
        title: '判断参数是否不为空（isNotEmpty）',
        label: 'isNotEmpty',
        info: '判断参数是否不为空 isnotempty("")=0',
        key: '0-3-2',
      },
      {
        title: '求最大值（max）',
        label: 'max',
        info: '求最大值 max (1,2,3,5,4) = 5',
        key: '0-3-3',
      },
      {
        title: '求最小值（min）',
        label: 'min',
        info: '求最小值 min (1,2,3,5,4) = 1',
        key: '0-3-4',
      },
      { title: '求均值（ave）', label: 'ave', info: '求均值 ave (1,2,3)=2', key: '0-3-5' },
      {
        title: '计数（count）',
        label: 'count',
        info: '计数 count(1,"2",3,"5",1,1,4) = 7',
        key: '0-3-6',
      },
      {
        title: '计数非空参数（countNotNull）',
        label: 'countNotNull',
        info: '计数非空参数 countnotnull(1,,"2",,,,1,1,4) = 5',
        key: '0-3-7',
      },
      {
        title: '计数空参数（countNull）',
        label: 'countNull',
        info: '计数空参数 countnull(1,,"2",,,,1,1,4) = 4',
        key: '0-3-8',
      },
      { title: '求和（sum）', label: 'sum', info: '求和 sum (1,2,3,4,5) = 15', key: '0-3-9' },
      { title: '求标准偏差（stddev）', label: 'stddev', info: '求标准偏差', key: '0-3-10' },
      {
        title: '求数组中的一个值（getAt）',
        label: 'getAt',
        info: '求数组中的一个值 getat (0,"2","3")= "2" getat (0,2,3)= 2',
        key: '0-3-11',
      },
      {
        title: '求去掉重复元素的集合（distinct）',
        label: 'distinct',
        info: '返回新的去掉重复元素的集合（set）',
        key: '0-3-12',
      },
    ],
  },
  {
    title: '日期计算',
    key: '0-4',
    children: [
      {
        title: '当前日期[包括时间]（currentDatetime）',
        label: 'currentDatetime',
        info: '当前日期 包括时间',
        key: '0-4-1',
      },
      {
        title: '当前日期（currentDate）',
        label: 'currentDate',
        info: '当前日期 时间为0点',
        key: '0-4-2',
      },
      {
        title: '当前时间戳（currentTimestamp）',
        label: 'currentTimestamp',
        info: '当前时间戳',
        key: '0-4-3',
      },
      {
        title: '取日期在月中的序号（day）',
        label: 'day',
        info: '取日期在月中的序号，从1开始',
        key: '0-4-4',
      },
      { title: '取日期的年份（year）', label: 'year', info: '取日期的年份', key: '0-4-5' },
      { title: '取日期的月份（month）', label: 'month', info: '取日期的月份', key: '0-4-6' },
      {
        title: '取日期在当年中的第几周（week）',
        label: 'week',
        info: '取日期在当年中 第几周',
        key: '0-4-7',
      },
      {
        title: '取日期的星期几（weekday）',
        label: 'weekday',
        info: '取日期的星期几，周日为0，周一~六为1~6',
        key: '0-4-8',
      },
      { title: '格式化日期（formatDate）', label: 'formatDate', info: '格式化日期', key: '0-4-9' },
      {
        title: '求两日期之间的天数[返回整数]（daySpan）',
        label: 'daySpan',
        info: '求两日期之间的天数，返回整数，计算这个周期中的天数, 包括 beginTime，endTime',
        key: '0-4-10',
      },
      {
        title: '求两日期之间的天数[返回浮点数]（timeSpan）',
        label: 'timeSpan',
        info: '求两日期之间的天数，或者转换‘5D3H’这样的字符串',
        key: '0-4-11',
      },
      { title: '加时间段（addTime）', label: 'addTime', info: '加天数', key: '0-4-12' },
      { title: '加天数（addDays）', label: 'addDays', info: '加天数', key: '0-4-13' },
      { title: '加月数（addMonths）', label: 'addMonths', info: '加月数', key: '0-4-14' },
      { title: '加年数（addYears）', label: 'addYears', info: '加年数', key: '0-4-15' },
      {
        title: '截断日期（truncDate）',
        label: 'truncDate',
        info: '截断日期 第二个参数 Y ，M , D 分别返回一年、月的第一天 ，或者一日的零点',
        key: '0-4-16',
      },
      {
        title: '求这个月的最后一天（lastOfMonth）',
        label: 'lastOfMonth',
        info: '求这个月的最后一天',
        key: '0-4-17',
      },
      { title: '转换为日期（toDate）', label: 'toDate', info: '转换为日期', key: '0-4-18' },
    ],
  },
  {
    title: '选择函数',
    key: '0-5',
    children: [
      {
        title: '条件判断（if）',
        label: 'if',
        info: 'if (1,2,3)= 2 if (0,"2","3")= "3"',
        key: '0-5-1',
      },
      {
        title: '条件匹配（case）',
        label: 'case',
        info: '第一个参数是条件，后面匹配值成对出现，不成对的为默认值 case(1,2,3)= null，case(1, 2,3, 1,"5")= "5"，case(0, 1, "2","3")= "3"',
        key: '0-5-2',
      },
      { title: '空值转换（nvl）', label: 'nvl', info: '空值转换', key: '0-5-3' },
    ],
  },
  {
    title: '哈希与编码',
    key: '0-6',
    children: [
      {
        title: 'SHA-256 稳定摘要（sha256）',
        label: 'sha256',
        info: '字符串按 UTF-8 计算，非字符串按键排序后的 JSON 计算（保留数组顺序）；返回 64 位小写十六进制，空值返回 null',
        key: '0-6-1',
      },
    ],
  },
];
