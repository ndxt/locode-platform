import {
  AppWindow,
  BookOpen,
  Building2,
  CalendarDays,
  Database,
  FileTerminal,
  IdCard,
  ListChecks,
  MonitorCog,
  Network,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Landmark,
} from 'lucide-react';
import type { AdminNavigationGroup, AdminViewId } from './types';

export const ADMIN_DEFAULT_VIEW_ID: AdminViewId = 'admin.system.unit';

export const ADMIN_VIEW_LABELS: Record<AdminViewId, string> = {
  'admin.myApplications': '我的应用',
  'admin.personalSettings': '个人设置',
  'admin.system.unit': '机构维护',
  'admin.system.user': '用户管理',
  'admin.system.log': '系统日志',
  'admin.system.calendar': '企业日历',
  'admin.dept.unit': '部门机构',
  'admin.dept.user': '部门用户',
  'admin.application.authorization': '授权管理',
  'admin.application.apk': 'Apk 管理',
  'admin.tenant.current': '当前租户',
  'admin.tenant': '租户管理',
  'admin.resource.database': '数据与服务',
  'admin.resource.dictionary': '数据字典',
  'admin.resource.validationRule': '校验规则',
  'admin.resource.permissionExpression': '权限表达式',
};

const ADMIN_VIEW_ID_SET = new Set<AdminViewId>(Object.keys(ADMIN_VIEW_LABELS) as AdminViewId[]);

export function isAdminViewId(value: unknown): value is AdminViewId {
  return typeof value === 'string' && ADMIN_VIEW_ID_SET.has(value as AdminViewId);
}

export const ADMIN_NAVIGATION_GROUPS: AdminNavigationGroup[] = [
  {
    id: 'system',
    label: '系统管理',
    icon: SlidersHorizontal,
    items: [
      {
        id: 'admin.system.unit',
        label: ADMIN_VIEW_LABELS['admin.system.unit'],
        description: '组织机构、部门层级与人员管理',
        authorizationScope: 'admin',
        icon: Building2,
      },
      {
        id: 'admin.system.user',
        label: ADMIN_VIEW_LABELS['admin.system.user'],
        description: '用户账号、状态与权限管理',
        authorizationScope: 'admin',
        icon: IdCard,
      },
      {
        id: 'admin.system.log',
        label: ADMIN_VIEW_LABELS['admin.system.log'],
        description: '操作日志与登录记录查询',
        authorizationScope: 'admin',
        icon: ScrollText,
      },
      {
        id: 'admin.system.calendar',
        label: ADMIN_VIEW_LABELS['admin.system.calendar'],
        description: '工作日、节假日与业务日历管理',
        authorizationScope: 'admin',
        icon: CalendarDays,
      },
    ],
  },
  {
    id: 'department',
    label: '部门管理',
    icon: Network,
    items: [
      {
        id: 'admin.dept.unit',
        label: ADMIN_VIEW_LABELS['admin.dept.unit'],
        description: '部门机构层级、排序与机构用户维护',
        authorizationScope: 'admin',
        icon: Building2,
      },
      {
        id: 'admin.dept.user',
        label: ADMIN_VIEW_LABELS['admin.dept.user'],
        description: '部门用户树、机构关系与角色关系维护',
        authorizationScope: 'admin',
        icon: IdCard,
      },
    ],
  },
  {
    id: 'application',
    label: '应用管理',
    icon: MonitorCog,
    items: [
      {
        id: 'admin.application.authorization',
        label: ADMIN_VIEW_LABELS['admin.application.authorization'],
        description: '应用授权关系与授权范围管理',
        authorizationScope: 'application',
        icon: ShieldCheck,
      },
      {
        id: 'admin.application.apk',
        label: ADMIN_VIEW_LABELS['admin.application.apk'],
        description: '移动端安装包与发布管理',
        authorizationScope: 'application',
        icon: AppWindow,
      },
    ],
  },
  {
    id: 'tenant',
    label: '租户信息',
    icon: Landmark,
    items: [
      {
        id: 'admin.tenant.current',
        label: ADMIN_VIEW_LABELS['admin.tenant.current'],
        description: '当前租户基础资料查看与维护',
        authorizationScope: 'admin',
        icon: Users,
      },
      {
        id: 'admin.tenant',
        label: ADMIN_VIEW_LABELS['admin.tenant'],
        description: '租户全量管理（仅系统管理员）',
        authorizationScope: 'admin',
        icon: Landmark,
      },
    ],
  },
  {
    id: 'resource',
    label: '资源管理',
    icon: Database,
    items: [
      {
        id: 'admin.resource.database',
        label: ADMIN_VIEW_LABELS['admin.resource.database'],
        description: '数据源、服务与数据表治理',
        authorizationScope: 'admin',
        icon: Database,
      },
      {
        id: 'admin.resource.dictionary',
        label: ADMIN_VIEW_LABELS['admin.resource.dictionary'],
        description: '业务数据字典治理',
        authorizationScope: 'admin',
        icon: BookOpen,
      },
      {
        id: 'admin.resource.validationRule',
        label: ADMIN_VIEW_LABELS['admin.resource.validationRule'],
        description: '数据校验规则治理',
        authorizationScope: 'admin',
        icon: ListChecks,
      },
      {
        id: 'admin.resource.permissionExpression',
        label: ADMIN_VIEW_LABELS['admin.resource.permissionExpression'],
        description: '权限表达式治理',
        authorizationScope: 'admin',
        icon: FileTerminal,
      },
    ],
  },
];

export function findAdminNavigationItem(viewId: AdminViewId) {
  return ADMIN_NAVIGATION_GROUPS.flatMap((group) => group.items).find((item) => item.id === viewId);
}

export function findAdminNavigationGroupByViewId(viewId: AdminViewId) {
  return ADMIN_NAVIGATION_GROUPS.find((group) => group.items.some((item) => item.id === viewId));
}
