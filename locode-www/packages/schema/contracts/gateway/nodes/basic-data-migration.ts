import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, typedValueProp } from '../props';

export const basicDataMigrationProps: ContractProps = [
  propEntry(
    'action',
    enumProp(
      '迁移操作',
      [
        enumOption('overview', '迁移总览'),
        enumOption('configure', '配置机构迁入位置与对应关系'),
        enumOption('compare', '发起只读比对'),
        enumOption('differences', '读取差异列表'),
        enumOption('detail', '读取逐字段详情'),
        enumOption('decide', '保存匹配与冲突决议'),
        enumOption('preview', '预览同步范围'),
        enumOption('synchronize', '启动同步任务'),
        enumOption('runs', '同步记录'),
        enumOption('run', '任务进度'),
        enumOption('pause', '安全暂停任务'),
        enumOption('resume', '校验后继续任务'),
        enumOption('stop', '停止并保留已提交数据'),
        enumOption('results', '逐项结果'),
        enumOption('retry', '重新比对后重试'),
        enumOption('workspace', '对象与目录汇总'),
        enumOption('effects', '迁移前后效果'),
        enumOption('rulesPreview', '预览多个问题组规则'),
        enumOption('rulesSave', '保存多个问题组规则'),
        enumOption('groups', '迁移问题分组'),
        enumOption('groupPreview', '预览整组决议'),
        enumOption('groupDecide', '保存整组决议'),
        enumOption('report', '导出迁移报告'),
        enumOption('script-definition', '迁移SQL定义（禁止直接执行）'),
      ],
      { default: 'overview', required: true },
    ),
  ),
  propEntry('input', typedValueProp('迁移请求对象；应用、租户与来源由服务端确定')),
];

export const basicDataMigrationContract: GatewayNodeContract = {
  componentType: 'Gateway.BasicDataMigration',
  nodeType: 'basic-data-migration',
  displayNameKey: '基础数据迁移',
  category: 'gateway-system',
  icon: 'Database',
  color: '#1677ff',
  description: '按对象、目录及筛选范围预览和异步迁移，自动补齐前置；scope + planDigest 绑定预检，展示预测与实际快照；rulesPreview/rulesSave 支持 presets + decisions，返回目录/明细模拟统计及数据版本绑定 receipt，保存后统一预检；pause/resume/stop 使用 runId + controlVersion + commandId；configure: rootPlacements[源根]={mode:ROOT} 表示无父机构迁入，{mode:PARENT,parentUnit:目标编码} 表示迁入已有机构下；roots 为原有显式绑定，preserveRootAttributes=true 保留绑定目标资料；仅目标租户管理员可用',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: basicDataMigrationProps,
  ports: {
    inputs: [{ id: 'params', label: '请求参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '迁移结果', dataType: 'object' }],
  },
};
