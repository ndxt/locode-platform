import type { ExpressionFunctionItem } from '@shenbi/expression-dialog';

export const flowExpressionFunctions: ExpressionFunctionItem[] = [
  {
    title: '设置临时变量（setValue）',
    label: 'setValue',
    info: `设置临时变量，setValue(变量名，变量值)
设置的临时变量只在当前这一次提交的执行过程中生效，不会持久化保存。
示例：setValue('retCode', true)`,
    key: '1-1',
  },
  {
    title: '设置变量（saveValue）',
    label: 'saveValue',
    info: `设置变量，saveValue(变量名，变量值)
变量和临时变量的区别就是会被持久化，后续节点也可以获取这个变量的值。
示例：saveValue('retCode', true)`,
    key: '1-2',
  },
  {
    title: '设置全局变量（saveGlobalValue）',
    label: 'saveGlobalValue',
    info: `设置全局变量，saveGlobalValue(变量名，变量值)
全局变量和变量的区别是全局变量在任何地方都会被访问到，变量只能在当前分支和下级分支中被访问到。
示例：saveGlobalValue('retCode', true)`,
    key: '1-2-3',
  },
  {
    title: '设置上级变量（saveSuperValue）',
    label: 'saveSuperValue',
    info: `设置上级变量，saveSuperValue(变量名，变量值)
上级变量和变量的区别是上级变量在当前分支的上级分支及其下级分支中被访问到，变量只能在当前分支和下级分支中被访问到。
示例：saveSuperValue('retCode', true)`,
    key: '1-3',
  },
  {
    title: '下节点操作人员（setNextOptUser）',
    label: 'setNextOptUser',
    info: `下节点操作人员，setNextOptUser(用户代码)
设置下一个交互操作节点的操作人员，只对当前分支的下一个交互节点有效。
示例：setNextOptUser(userCode)`,
    key: '1-4',
  },
  {
    title: '关闭节点（closeNodes）',
    label: 'closeNodes',
    info: `关闭节点，closeNodes(流程节点环节代码)
根据环节代码关闭节点关闭当前流程中的活跃节点。
示例：closeNodes('阅示节点')`,
    key: '1-5',
  },
  {
    title: '关闭游离节点（closeAllIsolatedNodes）',
    label: 'closeAllIsolatedNodes',
    info: `关闭游离节点示例，closeAllIsolatedNodes()
关闭当前流程中所有的活跃的游离节点，没有参数。
示例：closeAllIsolatedNodes()`,
    key: '1-6',
  },
  {
    title: '关闭其他节点（closeAllOtherNodes）',
    label: 'closeAllOtherNodes',
    info: `关闭其他节点，closeAllOtherNodes()
关闭当前流程中所有其他分支的活跃节点，没有参数。
示例：closeAllOtherNodes()`,
    key: '1-7',
  },
  {
    title: '删除办件角色（deleteFlowWorkTeam）',
    label: 'deleteFlowWorkTeam',
    info: `删除办件角色，deleteFlowWorkTeam（办件角色代码）
删除指定的办件角色中的人员。
示例：deleteFlowWorkTeam('JinBanRen')`,
    key: '1-8',
  },
  {
    title: '设置办件角色（assignFlowWorkTeam）',
    label: 'assignFlowWorkTeam',
    info: `设置办件角色，assignFlowWorkTeam（办件角色代码，用户代码或者用户代码列表）
将指定的用户可以是多个，设置为办件角色。
示例：assignFlowWorkTeam('JinBanRen',userCodes)`,
    key: '1-9',
  },
  {
    title: '删除办件机构（deleteFlowOrganize）',
    label: 'deleteFlowOrganize',
    info: `删除办件机构，deleteFlowOrganize(办件机构角色代码)
删除指定的角色的办件机构。
示例：deleteFlowOrganize('XieBanDanWei')`,
    key: '1-10',
  },
  {
    title: '设置办件机构（assignFlowOrganize）',
    label: 'assignFlowOrganize',
    info: `设置办件机构，assignFlowOrganize(办件机构角色代码，机构代码或者机构代码列表）
将指定的机构可以是多个，设置为办件机构。
示例：assignFlowOrganize('XieBanDanWei',unitCodes)`,
    key: '1-11',
  },
  {
    title: '发送流程消息（event）',
    label: 'event',
    info: `发送流程消息，event(消息代码，消息参数)；
发送消息（事件）给当前流程。
示例：event('YiChubuTongYi'，'已初步同意')`,
    key: '1-12',
  },
  {
    title: '发送父流程消息（parentEvent）',
    label: 'parentEvent',
    info: `发送父流程消息，parentEvent(消息代码，消息参数)；
发送消息（事件）给当前流程的父流程。
示例：parentEvent('ZiLiuChengYiZouWan'，'已初步同意')`,
    key: '1-13',
  },
  {
    title: '发送通知消息（sendMessage）',
    label: 'sendMessage',
    info: `发送通知消息，sendMessage(用户代码可以是多个，消息标题，消息内容)
发送通知消息，可以同时发送给多个人。
示例：sendMessage(userCodes，'系统通知'，'明天来开会')`,
    key: '1-14',
  },
  {
    title: '暂停计时（suspendTimer）',
    label: 'suspendTimer',
    info: `暂停计时，suspendTimer()
暂停当前流程计时。
示例：suspendTimer()`,
    key: '1-15',
  },
  {
    title: '恢复计时（activizeTimer）',
    label: 'activizeTimer',
    info: `恢复计时，activizeTimer()
恢复当前流程计时。
示例：activizeTimer()`,
    key: '1-16',
  },
  {
    title: '重置计时期限（resetTimeLimit）',
    label: 'resetTimeLimit',
    info: `重置计时期限，resetTimeLimit (新的流程期限)
重置当前流程计时期限。
示例：resetTimeLimit('8D5H')`,
    key: '1-17',
  },
  {
    title: '条件控制语句（runIf）',
    label: 'runIf',
    info: `条件控制语句，runIf (条件，语句A[,语句B])
当条件满足（为true）时，执行语句A；否则如果有语句B执行语句B，没有直接退出）。条件控制语句时可以嵌套的。
示例：runIf(a>b, setValue('retCode', a))
runIf(a>b,setValue('retCode',a),setValue('retCode',b))
// runIf函数可以嵌套
runIf(a>b, runIf(c>a, setValue('retCode', c)))`,
    key: '1-21',
  },
];
