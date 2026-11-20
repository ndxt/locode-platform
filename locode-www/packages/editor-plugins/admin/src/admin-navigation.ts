import { adminText } from './i18n';
import {
  AppWindow,
  BookA,
  Boxes,
  CalendarDays,
  Database,
  HardDrive,
  FileTerminal,
  ListChecks,
  Building2,
  ScrollText,
  SquareCheck,
  ShieldCheck,
  Cog,
  Users,
  Contact,
  Store,
  Landmark,
} from 'lucide-react';
import type { AdminNavigationGroup, AdminViewId } from './types';

export const ADMIN_DEFAULT_VIEW_ID: AdminViewId = 'admin.system.unit';

export const ADMIN_VIEW_LABELS: Record<AdminViewId, string> = {
  get 'admin.myApplications'() {
    return adminText('myApplications');
  },
  get 'admin.personalSettings'() {
    return adminText('personalSettings');
  },
  get 'admin.system.unit'() {
    return adminText('systemUnit');
  },
  get 'admin.system.user'() {
    return adminText('systemUser');
  },
  get 'admin.system.log'() {
    return adminText('systemLog');
  },
  get 'admin.system.calendar'() {
    return adminText('systemCalendar');
  },
  get 'admin.dept.unit'() {
    return adminText('departmentUnit');
  },
  get 'admin.dept.user'() {
    return adminText('departmentUser');
  },
  get 'admin.application.authorization'() {
    return adminText('authorization');
  },
  get 'admin.application.apk'() {
    return adminText('apk');
  },
  get 'admin.tenant.current'() {
    return adminText('currentTenant');
  },
  get 'admin.tenant.models'() {
    return adminText('tenantModelSettings');
  },
  get 'admin.tenant'() {
    return adminText('tenant');
  },
  get 'admin.resource.database'() {
    return adminText('database');
  },
  get 'admin.resource.dictionary'() {
    return adminText('dictionary');
  },
  get 'admin.resource.validationRule'() {
    return adminText('validationRule');
  },
  get 'admin.resource.permissionExpression'() {
    return adminText('permissionExpression');
  },
};

export const ADMIN_NAVIGATION_GROUPS: AdminNavigationGroup[] = [
  {
    id: 'system',
    get label() {
      return adminText('systemManagement');
    },
    icon: Cog,
    items: [
      {
        id: 'admin.system.unit',
        get label() {
          return ADMIN_VIEW_LABELS['admin.system.unit'];
        },
        get description() {
          return adminText('systemUnitDescription');
        },
        authorizationScope: 'admin',
        icon: Boxes,
      },
      {
        id: 'admin.system.user',
        get label() {
          return ADMIN_VIEW_LABELS['admin.system.user'];
        },
        get description() {
          return adminText('systemUserDescription');
        },
        authorizationScope: 'admin',
        icon: Users,
      },
      {
        id: 'admin.system.log',
        get label() {
          return ADMIN_VIEW_LABELS['admin.system.log'];
        },
        get description() {
          return adminText('systemLogDescription');
        },
        authorizationScope: 'admin',
        icon: ScrollText,
      },
      {
        id: 'admin.system.calendar',
        get label() {
          return ADMIN_VIEW_LABELS['admin.system.calendar'];
        },
        get description() {
          return adminText('systemCalendarDescription');
        },
        authorizationScope: 'admin',
        icon: CalendarDays,
      },
    ],
  },
  {
    id: 'department',
    get label() {
      return adminText('departmentManagement');
    },
    icon: Building2,
    items: [
      {
        id: 'admin.dept.unit',
        get label() {
          return ADMIN_VIEW_LABELS['admin.dept.unit'];
        },
        get description() {
          return adminText('departmentUnitDescription');
        },
        authorizationScope: 'admin',
        icon: Boxes,
      },
      {
        id: 'admin.dept.user',
        get label() {
          return ADMIN_VIEW_LABELS['admin.dept.user'];
        },
        get description() {
          return adminText('departmentUserDescription');
        },
        authorizationScope: 'admin',
        icon: Users,
      },
    ],
  },
  {
    id: 'application',
    get label() {
      return adminText('permissionManagement');
    },
    icon: ShieldCheck,
    items: [
      {
        id: 'admin.application.authorization',
        get label() {
          return ADMIN_VIEW_LABELS['admin.application.authorization'];
        },
        get description() {
          return adminText('authorizationDescription');
        },
        authorizationScope: 'application',
        icon: SquareCheck,
      },
      {
        id: 'admin.application.apk',
        get label() {
          return ADMIN_VIEW_LABELS['admin.application.apk'];
        },
        get description() {
          return adminText('apkDescription');
        },
        authorizationScope: 'application',
        icon: AppWindow,
      },
    ],
  },
  {
    id: 'tenant',
    get label() {
      return adminText('tenantInformation');
    },
    icon: Store,
    items: [
      {
        id: 'admin.tenant.current',
        get label() {
          return ADMIN_VIEW_LABELS['admin.tenant.current'];
        },
        get description() {
          return adminText('currentTenantDescription');
        },
        authorizationScope: 'admin',
        icon: Contact,
      },
      {
        id: 'admin.tenant.models',
        get label() {
          return ADMIN_VIEW_LABELS['admin.tenant.models'];
        },
        get description() {
          return adminText('tenantModelSettingsDescription');
        },
        authorizationScope: 'admin',
        icon: Cog,
      },
      {
        id: 'admin.tenant',
        get label() {
          return ADMIN_VIEW_LABELS['admin.tenant'];
        },
        get description() {
          return adminText('tenantDescription');
        },
        authorizationScope: 'admin',
        icon: Landmark,
      },
    ],
  },
  {
    id: 'resource',
    get label() {
      return adminText('resourceManagement');
    },
    icon: Database,
    items: [
      {
        id: 'admin.resource.database',
        get label() {
          return ADMIN_VIEW_LABELS['admin.resource.database'];
        },
        get description() {
          return adminText('databaseDescription');
        },
        authorizationScope: 'admin',
        icon: HardDrive,
      },
      {
        id: 'admin.resource.dictionary',
        get label() {
          return ADMIN_VIEW_LABELS['admin.resource.dictionary'];
        },
        get description() {
          return adminText('dictionaryDescription');
        },
        authorizationScope: 'admin',
        icon: BookA,
      },
      {
        id: 'admin.resource.validationRule',
        get label() {
          return ADMIN_VIEW_LABELS['admin.resource.validationRule'];
        },
        get description() {
          return adminText('validationRuleDescription');
        },
        authorizationScope: 'admin',
        icon: ListChecks,
      },
      {
        id: 'admin.resource.permissionExpression',
        get label() {
          return ADMIN_VIEW_LABELS['admin.resource.permissionExpression'];
        },
        get description() {
          return adminText('permissionExpressionDescription');
        },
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
