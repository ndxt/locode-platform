import type { ApplicationMapNodeKind } from '@shenbi/application-map';

export const APPLICATION_MAP_PANEL_ID = 'application-map';
export const APPLICATION_MAP_WORKBENCH_VIEW_ID = 'application-map.workspace';
export const APPLICATION_MAP_INSPECTOR_ID = 'application-map.properties';
export const APPLICATION_MAP_DRAG_MIME = 'application/x-locode-application-map-node';

export interface ApplicationMapPaletteItem {
  kind: ApplicationMapNodeKind;
  label: string;
  description: string;
  surfaceKind?: 'page' | 'modal' | 'drawer' | undefined;
}

export const APPLICATION_MAP_PALETTE: ApplicationMapPaletteItem[] = [
  { kind: 'entry', label: '应用入口', description: '用户进入应用的入口' },
  { kind: 'menu', label: '菜单', description: '导航菜单或业务分组' },
  { kind: 'surface', surfaceKind: 'page', label: '页面', description: '列表、详情、表单或工作台' },
  {
    kind: 'surface',
    surfaceKind: 'modal',
    label: '弹窗',
    description: '弹窗与内部表单或嵌套页面',
  },
  {
    kind: 'surface',
    surfaceKind: 'drawer',
    label: '抽屉',
    description: '抽屉与内部详情或嵌套页面',
  },
];
