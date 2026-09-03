import type { ApplicationMapNodeKind } from '@shenbi/application-map';

export const APPLICATION_MAP_PANEL_ID = 'application-map';
export const APPLICATION_MAP_WORKBENCH_VIEW_ID = 'application-map.workspace';
export const APPLICATION_MAP_INSPECTOR_ID = 'application-map.properties';
export const APPLICATION_MAP_DRAG_MIME = 'application/x-locode-application-map-node';

export interface ApplicationMapPaletteItem {
  kind: ApplicationMapNodeKind;
  label: string;
  description: string;
  surfaceKind?: 'page' | undefined;
  pageType?: string | undefined;
}

export const APPLICATION_MAP_PALETTE: ApplicationMapPaletteItem[] = [
  { kind: 'entry', label: '应用入口', description: '用户进入应用的入口' },
  { kind: 'menu', label: '菜单树', description: '应用入口下唯一的树形导航节点' },
  {
    kind: 'surface',
    surfaceKind: 'page',
    pageType: 'list',
    label: '列表页面',
    description: '查询条件、数据列表和行操作',
  },
  {
    kind: 'surface',
    surfaceKind: 'page',
    pageType: 'form',
    label: '表单页面',
    description: '录入、校验和提交业务数据',
  },
  {
    kind: 'surface',
    surfaceKind: 'page',
    pageType: 'detail',
    label: '详情页面',
    description: '展示业务详情和关联操作',
  },
];
