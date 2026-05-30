import { Fragment, type ComponentType } from 'react';
import type { ComponentResolver } from '../types/contracts';

type ResolvableComponent = ComponentType<Record<string, unknown>> | string;

const ANTD_COMPONENT_NAMES = [
  // 通用
  'Button',
  'Typography',
  // 布局
  'Row',
  'Col',
  'Layout',
  'Space',
  'Divider',
  'Flex',
  // 导航
  'Menu',
  'Breadcrumb',
  'Dropdown',
  'Pagination',
  'Steps',
  // 数据录入
  'Form',
  'Input',
  'InputNumber',
  'Select',
  'Cascader',
  'TreeSelect',
  'DatePicker',
  'TimePicker',
  'Checkbox',
  'Radio',
  'Switch',
  'Slider',
  'Upload',
  'Transfer',
  'ColorPicker',
  'Rate',
  'Mentions',
  // 数据展示
  'Table',
  'Descriptions',
  'List',
  'Card',
  'Tabs',
  'Tree',
  'Collapse',
  'Timeline',
  'Tag',
  'Tooltip',
  'Popover',
  'Popconfirm',
  'Badge',
  'Avatar',
  'Calendar',
  'Carousel',
  'Image',
  'Statistic',
  'Segmented',
  'Empty',
  'QRCode',
  // 反馈
  'Modal',
  'Drawer',
  'Alert',
  'Progress',
  'Skeleton',
  'Spin',
  'Result',
  'Watermark',
  // 其他
  'Anchor',
  'FloatButton',
  'Splitter',
  'ConfigProvider',
  'App',
] as const;

export function antdResolver(antdModule: Record<string, unknown>): ComponentResolver {
  const map: Record<string, ResolvableComponent> = {};
  for (const name of ANTD_COMPONENT_NAMES) {
    if (antdModule[name]) {
      map[name] = antdModule[name] as ComponentType<Record<string, unknown>>;
    }
  }
  return createResolver(map);
}

function canReadDotPathValue(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function resolveFromDotPath(source: Record<string, unknown>, path: string): unknown {
  let current: unknown = source;
  for (const key of path.split('.')) {
    if (!canReadDotPathValue(current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function createResolver(
  initialMap: Record<string, ResolvableComponent> = {},
): ComponentResolver {
  const components: Record<string, ResolvableComponent> = { ...initialMap };

  return {
    resolve(componentType: string) {
      if (typeof componentType !== 'string' || !componentType.trim()) {
        return null;
      }

      if (componentType === '__fragment') {
        return Fragment;
      }

      if (components[componentType]) {
        return components[componentType];
      }

      if (componentType.includes('.')) {
        const [root] = componentType.split('.');
        if (root && components[root]) {
          return (resolveFromDotPath(components, componentType) as ResolvableComponent) ?? null;
        }
      }

      return null;
    },
    register(componentType: string, component: ComponentType<Record<string, unknown>>) {
      components[componentType] = component;
    },
    registerAll(map: Record<string, ComponentType<Record<string, unknown>>>) {
      Object.assign(components, map);
    },
    has(componentType: string) {
      return this.resolve(componentType) !== null;
    },
  };
}
