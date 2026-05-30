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
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { AdminNavigationGroup, AdminViewId } from '../types';

export const ADMIN_DEFAULT_VIEW_ID: AdminViewId = 'admin.system.unit';

export const ADMIN_VIEW_LABELS: Record<AdminViewId, string> = {
  'admin.system.unit': '机构维护',
  'admin.system.user': '用户管理',
  'admin.system.log': '系统日志',
  'admin.system.calendar': '企业日历',
  'admin.application.authorization': '授权管理',
  'admin.application.apk': 'Apk 管理',
  'admin.tenant.current': '当前租户',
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
        description: '维护组织机构、部门层级与基础单位信息',
        authorizationScope: 'admin',
        icon: Building2,
      },
      {
        id: 'admin.system.user',
        label: ADMIN_VIEW_LABELS['admin.system.user'],
        description: '管理用户账号、状态与组织归属',
        authorizationScope: 'admin',
        icon: IdCard,
      },
      {
        id: 'admin.system.log',
        label: ADMIN_VIEW_LABELS['admin.system.log'],
        description: '查看平台操作日志和登录日志',
        authorizationScope: 'admin',
        icon: ScrollText,
      },
      {
        id: 'admin.system.calendar',
        label: ADMIN_VIEW_LABELS['admin.system.calendar'],
        description: '维护企业工作日、节假日与业务日历',
        authorizationScope: 'admin',
        icon: CalendarDays,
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
        description: '管理应用授权关系和授权范围',
        authorizationScope: 'application',
        icon: ShieldCheck,
      },
      {
        id: 'admin.application.apk',
        label: ADMIN_VIEW_LABELS['admin.application.apk'],
        description: '维护移动端安装包和发布信息',
        authorizationScope: 'application',
        icon: AppWindow,
      },
    ],
  },
  {
    id: 'tenant',
    label: '租户信息',
    icon: Users,
    items: [
      {
        id: 'admin.tenant.current',
        label: ADMIN_VIEW_LABELS['admin.tenant.current'],
        description: '查看与维护当前租户基础资料',
        authorizationScope: 'admin',
        icon: Users,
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
        description: '后台级数据源、服务和数据表治理入口',
        authorizationScope: 'admin',
        icon: Database,
      },
      {
        id: 'admin.resource.dictionary',
        label: ADMIN_VIEW_LABELS['admin.resource.dictionary'],
        description: '后台级数据字典治理入口',
        authorizationScope: 'admin',
        icon: BookOpen,
      },
      {
        id: 'admin.resource.validationRule',
        label: ADMIN_VIEW_LABELS['admin.resource.validationRule'],
        description: '后台级校验规则治理入口',
        authorizationScope: 'admin',
        icon: ListChecks,
      },
      {
        id: 'admin.resource.permissionExpression',
        label: ADMIN_VIEW_LABELS['admin.resource.permissionExpression'],
        description: '后台级权限表达式治理入口',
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
