import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

function applicationPageContract(componentType: string, description: string): ComponentContract {
  return {
    componentType,
    runtimeType: `locode.${componentType}`,
    category: 'other',
    icon: 'AppWindow',
    version: COMPONENT_CONTRACT_V1_VERSION,
    description,
    usageScenario: '平台自定义应用登录页面或框架页面；运行能力由应用宿主提供，设计阶段显示占位内容',
    props: defineContractProps({
      className: { type: 'string', allowExpression: true, description: '组件样式类' },
      style: { type: 'object', allowExpression: true, description: '组件展示样式' },
    }),
  };
}

export const applicationOutletContract = applicationPageContract(
  'ApplicationOutlet',
  '应用框架当前业务页面内容插槽，框架必须且只能挂载一个',
);
export const applicationMenuContract = applicationPageContract(
  'ApplicationMenu',
  '后台授权的应用运行菜单，点击由宿主切换业务页面',
);
export const applicationUserMenuContract = applicationPageContract(
  'ApplicationUserMenu',
  '当前用户菜单，访客显示登录入口',
);
export const applicationImEntryContract = applicationPageContract(
  'ApplicationImEntry',
  '顶部即时通讯入口插槽，连接与消息由应用宿主管理',
);
export const applicationLoginFormContract = applicationPageContract(
  'ApplicationLoginForm',
  '应用登录表单，复用宿主账号和企业目录认证及验证码流程',
);
