import type { ApplicationMapNodeKind } from '@shenbi/application-map';

export const APPLICATION_MAP_PANEL_ID = 'application-map';
export const APPLICATION_MAP_WORKBENCH_VIEW_ID = 'application-map.workspace';
export const APPLICATION_MAP_INSPECTOR_ID = 'application-map.properties';
export const APPLICATION_MAP_DRAG_MIME = 'application/x-locode-application-map-node';

export interface ApplicationMapPaletteItem {
  kind: ApplicationMapNodeKind;
  label: string;
  description: string;
  interactionKind?: 'modal' | 'drawer' | 'confirm' | undefined;
}

export const APPLICATION_MAP_PALETTE: ApplicationMapPaletteItem[] = [
  { kind: 'entry', label: '应用入口', description: '用户进入应用的入口' },
  { kind: 'menu', label: '菜单', description: '导航菜单或业务分组' },
  { kind: 'page', label: '页面', description: '列表、详情、表单或工作台' },
  { kind: 'module', label: '页面模块', description: '语义业务块与功能模块' },
  {
    kind: 'interaction',
    interactionKind: 'modal',
    label: '弹窗',
    description: '模态弹窗及其内部模块',
  },
  {
    kind: 'interaction',
    interactionKind: 'drawer',
    label: '抽屉',
    description: '侧滑抽屉及其内部模块',
  },
  {
    kind: 'interaction',
    interactionKind: 'confirm',
    label: '确认框',
    description: '确认操作与递归后续动作',
  },
  { kind: 'api', label: '接口', description: '页面或模块调用的 API' },
];
