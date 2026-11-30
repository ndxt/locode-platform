import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formContract as pageFormContract } from './page/data-entry/form';
import { tableContract as pageTableContract } from './page/data-display/table';
import { gatewayContractByKind, gatewayContracts } from './gateway';
import { contractPropsToRecord } from '../types';
import {
  builtinContractMap,
  builtinContracts,
  getBuiltinContractForSurface,
  getBuiltinContractsForSurface,
  getMobileBuiltinContract,
  mobileBuiltinContractMap,
  mobileBuiltinContracts,
} from './index';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const removedRootShimNames = [
  'button',
  'card',
  'charts',
  'container',
  'data-display-1',
  'data-display-2',
  'data-entry-1',
  'data-entry-2',
  'data-entry-3',
  'data-entry-4',
  'descriptions',
  'divider-flex',
  'drawer',
  'feedback',
  'float-button',
  'form-item',
  'form',
  'gateway-contracts',
  'grid',
  'input',
  'layout',
  'modal',
  'model',
  'navigation',
  'other',
  'select',
  'space',
  'table',
  'tabs',
  'tree',
  'typography',
];

describe('contract folder layout', () => {
  it('uses page, mobile and gateway as the component contract entry folders', () => {
    expect(pageFormContract.componentType).toBe('Form');
    expect(pageTableContract.componentType).toBe('Table');
    expect(mobileBuiltinContracts.map((contract) => contract.componentType)).toEqual([
      'AutoCenter',
      'Divider',
      'Grid',
      'Grid.Item',
      'SafeArea',
      'Space',
      'Button',
      'CapsuleTabs',
      'CapsuleTabs.Tab',
      'IndexBar',
      'IndexBar.Panel',
      'JumboTabs',
      'JumboTabs.Tab',
      'NavBar',
      'SideBar',
      'SideBar.Item',
      'TabBar',
      'TabBar.Item',
      'Tabs',
      'Tabs.Tab',
      'Cascader',
      'CascaderView',
      'CheckList',
      'CheckList.Item',
      'Checkbox',
      'Checkbox.Group',
      'FileUpload',
      'Form',
      'Form.Item',
      'Form.Header',
      'Input',
      'Picker',
      'CascadePicker',
      'DatePicker',
      'PickerView',
      'Radio',
      'Radio.Group',
      'Rate',
      'SearchBar',
      'Selector',
      'Slider',
      'Stepper',
      'Switch',
      'TextArea',
      'Avatar',
      'Card',
      'Collapse',
      'Collapse.Panel',
      'Ellipsis',
      'FloatingPanel',
      'Image',
      'ImageViewer',
      'ImageViewer.Multi',
      'InfiniteScroll',
      'List',
      'List.Item',
      'PageIndicator',
      'Segmented',
      'Steps',
      'Steps.Step',
      'Swiper',
      'Swiper.Item',
      'Tag',
      'WaterMark',
      'Footer',
      'ActionSheet',
      'Dialog',
      'Empty',
      'ErrorBlock',
      'Mask',
      'Modal',
      'Popover',
      'Popup',
      'ProgressBar',
      'ProgressCircle',
      'PullToRefresh',
      'Result',
      'Skeleton',
      'SwipeAction',
      'Toast',
      'Badge',
      'NoticeBar',
      'ConfigProvider',
      'Calendar',
      'CalendarPicker',
      'CalendarPickerView',
      'Dropdown',
      'Dropdown.Item',
      'FloatingBubble',
      'ImageUploader',
      'NumberKeyboard',
      'PasscodeInput',
      'ResultPage',
      'ResultPage.Card',
      'TreeSelect',
      'VirtualInput',
    ]);
    expect(Object.keys(mobileBuiltinContractMap)).toEqual([
      'AutoCenter',
      'Divider',
      'Grid',
      'Grid.Item',
      'SafeArea',
      'Space',
      'Button',
      'CapsuleTabs',
      'CapsuleTabs.Tab',
      'IndexBar',
      'IndexBar.Panel',
      'JumboTabs',
      'JumboTabs.Tab',
      'NavBar',
      'SideBar',
      'SideBar.Item',
      'TabBar',
      'TabBar.Item',
      'Tabs',
      'Tabs.Tab',
      'Cascader',
      'CascaderView',
      'CheckList',
      'CheckList.Item',
      'Checkbox',
      'Checkbox.Group',
      'FileUpload',
      'Form',
      'Form.Item',
      'Form.Header',
      'Input',
      'Picker',
      'CascadePicker',
      'DatePicker',
      'PickerView',
      'Radio',
      'Radio.Group',
      'Rate',
      'SearchBar',
      'Selector',
      'Slider',
      'Stepper',
      'Switch',
      'TextArea',
      'Avatar',
      'Card',
      'Collapse',
      'Collapse.Panel',
      'Ellipsis',
      'FloatingPanel',
      'Image',
      'ImageViewer',
      'ImageViewer.Multi',
      'InfiniteScroll',
      'List',
      'List.Item',
      'PageIndicator',
      'Segmented',
      'Steps',
      'Steps.Step',
      'Swiper',
      'Swiper.Item',
      'Tag',
      'WaterMark',
      'Footer',
      'ActionSheet',
      'Dialog',
      'Empty',
      'ErrorBlock',
      'Mask',
      'Modal',
      'Popover',
      'Popup',
      'ProgressBar',
      'ProgressCircle',
      'PullToRefresh',
      'Result',
      'Skeleton',
      'SwipeAction',
      'Toast',
      'Badge',
      'NoticeBar',
      'ConfigProvider',
      'Calendar',
      'CalendarPicker',
      'CalendarPickerView',
      'Dropdown',
      'Dropdown.Item',
      'FloatingBubble',
      'ImageUploader',
      'NumberKeyboard',
      'PasscodeInput',
      'ResultPage',
      'ResultPage.Card',
      'TreeSelect',
      'VirtualInput',
    ]);
    expect(getBuiltinContractsForSurface('mobile')).toBe(mobileBuiltinContracts);
    expect(getMobileBuiltinContract('FileUpload')).toEqual(builtinContractMap.FileUpload);
    expect(getMobileBuiltinContract('Button')?.runtimeType).toBe('antdMobile.Button');
    expect(getBuiltinContractForSurface('mobile', 'Button')).toBe(
      getMobileBuiltinContract('Button'),
    );
    expect(getMobileBuiltinContract('Container')).toBeUndefined();
    expect(getBuiltinContractForSurface('mobile', 'Container')).toBeUndefined();
    expect(gatewayContracts.length).toBeGreaterThan(0);
    expect(gatewayContractByKind.query?.componentType).toBe('Gateway.Query');
  });

  it('does not keep removed root component contract shims', () => {
    for (const name of removedRootShimNames) {
      for (const extension of ['.ts', '.js', '.d.ts', '.d.ts.map']) {
        expect(existsSync(path.join(currentDir, `${name}${extension}`))).toBe(false);
      }
    }
  });

  it('keeps builtin contract aggregation stable across the folder split', () => {
    const componentTypes = builtinContracts.map((contract) => contract.componentType);

    expect(componentTypes.length).toBe(Object.keys(builtinContractMap).length);
    expect(componentTypes.slice(0, 6)).toEqual([
      'Layout',
      'Layout.Header',
      'Layout.Content',
      'Layout.Footer',
      'Layout.Sider',
      'Container',
    ]);
    expect(componentTypes.slice(-6)).toEqual([
      'Chart.Line',
      'Chart.Column',
      'Chart.Bar',
      'Chart.Area',
      'Chart.Pie',
      'Chart.Gauge',
    ]);
  });

  it('exposes Ant Design Mobile Button props and setter groups independently', () => {
    const button = getMobileBuiltinContract('Button');
    expect(button).toBeDefined();
    expect(button).not.toBe(builtinContractMap.Button);
    expect(button?.setterGroups?.map((group) => group.key)).toEqual([
      'basic',
      'state',
      'appearance',
      'loading',
      'advanced',
    ]);

    const props = contractPropsToRecord(button?.props);
    expect(props.color?.enum).toEqual(['default', 'primary', 'success', 'warning', 'danger']);
    expect(props.fill?.enum).toEqual(['solid', 'outline', 'none']);
    expect(props.size?.enum).toEqual(['mini', 'small', 'middle', 'large']);
    expect(props.shape?.enum).toEqual(['default', 'rounded', 'rectangular']);
    expect(props.loading?.enum).toEqual([false, true, 'auto']);
    expect(props.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(button?.events?.onClick).toBeDefined();
    expect(button?.children).toMatchObject({ type: 'mixed', default: '按钮' });
  });

  it('exposes Ant Design Mobile AutoCenter as a layout wrapper', () => {
    const autoCenter = getMobileBuiltinContract('AutoCenter');
    expect(autoCenter).toBeDefined();
    expect(autoCenter?.runtimeType).toBe('antdMobile.AutoCenter');
    expect(autoCenter?.category).toBe('layout');
    expect(autoCenter?.setterGroups?.map((group) => group.key)).toEqual(['basic', 'advanced']);

    const props = contractPropsToRecord(autoCenter?.props);
    expect(Object.keys(props).sort()).toEqual(['className', 'style']);
    expect(autoCenter?.children).toMatchObject({ type: 'mixed', default: '居中内容' });
  });

  it('exposes Ant Design Mobile base layout contracts', () => {
    const dividerProps = contractPropsToRecord(getMobileBuiltinContract('Divider')?.props);
    expect(dividerProps.direction?.enum).toEqual(['horizontal', 'vertical']);
    expect(dividerProps.contentPosition?.enum).toEqual(['center', 'left', 'right']);
    expect(getMobileBuiltinContract('Divider')?.children).toMatchObject({
      type: 'mixed',
      default: '分割线',
    });

    const safeAreaProps = contractPropsToRecord(getMobileBuiltinContract('SafeArea')?.props);
    expect(safeAreaProps.position).toMatchObject({
      type: 'enum',
      enum: ['top', 'bottom'],
      required: true,
      default: 'bottom',
    });
    expect(safeAreaProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('SafeArea')?.children?.type).toBe('none');

    const spaceProps = contractPropsToRecord(getMobileBuiltinContract('Space')?.props);
    expect(spaceProps.direction?.enum).toEqual(['horizontal', 'vertical']);
    expect(spaceProps.align?.enum).toEqual(['start', 'end', 'center', 'baseline']);
    expect(spaceProps.justify?.enum).toEqual([
      'start',
      'end',
      'center',
      'between',
      'around',
      'evenly',
      'stretch',
    ]);
    expect(spaceProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Space')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('Space')?.children?.type).toBe('nodes');
  });

  it('exposes Ant Design Mobile Grid and Grid.Item contracts', () => {
    const gridProps = contractPropsToRecord(getMobileBuiltinContract('Grid')?.props);
    expect(gridProps.columns).toMatchObject({
      type: 'number',
      required: true,
      default: 3,
    });
    expect(gridProps.gap).toMatchObject({ type: 'any', default: 0, setter: 'json' });
    expect(gridProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Grid')?.children?.type).toBe('nodes');

    const gridItemProps = contractPropsToRecord(getMobileBuiltinContract('Grid.Item')?.props);
    expect(gridItemProps.span).toMatchObject({ type: 'number', default: 1 });
    expect(getMobileBuiltinContract('Grid.Item')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('Grid.Item')?.children?.type).toBe('nodes');
  });

  it('exposes Ant Design Mobile core navigation contracts', () => {
    const navBarProps = contractPropsToRecord(getMobileBuiltinContract('NavBar')?.props);
    expect(navBarProps.back).toMatchObject({ type: 'any', default: '', setter: 'text' });
    expect(navBarProps.backIcon).toMatchObject({ type: 'any', default: true, setter: 'json' });
    expect(navBarProps.left?.type).toBe('SchemaNode');
    expect(navBarProps.right?.type).toBe('SchemaNode');
    expect(navBarProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('NavBar')?.events?.onBack).toBeDefined();
    expect(getMobileBuiltinContract('NavBar')?.children).toMatchObject({
      type: 'mixed',
      default: '标题',
    });

    const tabBarProps = contractPropsToRecord(getMobileBuiltinContract('TabBar')?.props);
    expect(tabBarProps.safeArea).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('TabBar')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('TabBar')?.children?.type).toBe('nodes');

    const tabBarItemProps = contractPropsToRecord(getMobileBuiltinContract('TabBar.Item')?.props);
    expect(tabBarItemProps.key).toMatchObject({ type: 'string', required: true });
    expect(tabBarItemProps.icon?.type).toBe('SchemaNode');
    expect(getMobileBuiltinContract('TabBar.Item')?.events?.onClick).toBeDefined();

    const tabsProps = contractPropsToRecord(getMobileBuiltinContract('Tabs')?.props);
    expect(tabsProps.activeLineMode?.enum).toEqual(['auto', 'full', 'fixed']);
    expect(tabsProps.stretch).toMatchObject({ type: 'boolean', default: true });
    expect(tabsProps.direction?.enum).toEqual(['ltr', 'rtl']);
    expect(tabsProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Tabs')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('Tabs')?.children?.type).toBe('nodes');

    const tabsTabProps = contractPropsToRecord(getMobileBuiltinContract('Tabs.Tab')?.props);
    expect(tabsTabProps.key).toMatchObject({ type: 'string', required: true });
    expect(tabsTabProps.title).toMatchObject({ type: 'any', required: true, setter: 'text' });
    expect(tabsTabProps.destroyOnClose).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Tabs.Tab')?.children?.type).toBe('nodes');
  });

  it('exposes the remaining Ant Design Mobile navigation contracts', () => {
    const capsuleProps = contractPropsToRecord(getMobileBuiltinContract('CapsuleTabs')?.props);
    expect(capsuleProps.activeKey?.type).toBe('string');
    expect(getMobileBuiltinContract('CapsuleTabs')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('CapsuleTabs')?.children?.type).toBe('nodes');

    const capsuleTabProps = contractPropsToRecord(
      getMobileBuiltinContract('CapsuleTabs.Tab')?.props,
    );
    expect(capsuleTabProps.key).toMatchObject({ type: 'string', required: true });
    expect(capsuleTabProps.title).toMatchObject({ type: 'any', required: true, setter: 'text' });

    const jumboProps = contractPropsToRecord(getMobileBuiltinContract('JumboTabs')?.props);
    expect(jumboProps.defaultActiveKey?.type).toBe('string');
    expect(getMobileBuiltinContract('JumboTabs')?.events?.onChange).toBeDefined();

    const jumboTabProps = contractPropsToRecord(getMobileBuiltinContract('JumboTabs.Tab')?.props);
    expect(jumboTabProps.description).toMatchObject({ type: 'any', setter: 'text' });
    expect(jumboTabProps.destroyOnClose).toMatchObject({ type: 'boolean', default: false });

    const sideBarProps = contractPropsToRecord(getMobileBuiltinContract('SideBar')?.props);
    expect(sideBarProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('SideBar')?.events?.onChange).toBeDefined();

    const sideBarItemProps = contractPropsToRecord(getMobileBuiltinContract('SideBar.Item')?.props);
    expect(sideBarItemProps.key).toMatchObject({ type: 'string', required: true });
    expect(sideBarItemProps.disabled).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('SideBar.Item')?.children?.type).toBe('none');

    const indexBarProps = contractPropsToRecord(getMobileBuiltinContract('IndexBar')?.props);
    expect(indexBarProps.sticky).toMatchObject({ type: 'boolean', default: true });
    expect(indexBarProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('IndexBar')?.events?.onIndexChange).toBeDefined();

    const indexBarPanelProps = contractPropsToRecord(
      getMobileBuiltinContract('IndexBar.Panel')?.props,
    );
    expect(indexBarPanelProps.index).toMatchObject({ type: 'string', required: true });
    expect(indexBarPanelProps.title).toMatchObject({ type: 'any', setter: 'text' });
    expect(indexBarPanelProps.brief).toMatchObject({ type: 'any', setter: 'text' });
  });

  it('exposes Ant Design Mobile base data-display contracts', () => {
    const avatarProps = contractPropsToRecord(getMobileBuiltinContract('Avatar')?.props);
    expect(avatarProps.src).toMatchObject({ type: 'string', required: true });
    expect(avatarProps.fit?.enum).toEqual(['contain', 'cover', 'fill', 'none', 'scale-down']);
    expect(avatarProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Avatar')?.events?.onLoad).toBeDefined();

    const cardProps = contractPropsToRecord(getMobileBuiltinContract('Card')?.props);
    expect(cardProps.title).toMatchObject({ type: 'any', setter: 'text' });
    expect(cardProps.icon?.type).toBe('SchemaNode');
    expect(cardProps.extra?.type).toBe('SchemaNode');
    expect(cardProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Card')?.events?.onBodyClick).toBeDefined();
    expect(getMobileBuiltinContract('Card')?.children?.type).toBe('nodes');

    const ellipsisProps = contractPropsToRecord(getMobileBuiltinContract('Ellipsis')?.props);
    expect(ellipsisProps.content).toMatchObject({
      type: 'string',
      required: true,
      setter: 'textarea',
    });
    expect(ellipsisProps.direction?.enum).toEqual(['start', 'end', 'middle']);
    expect(ellipsisProps.rows).toMatchObject({ type: 'number', default: 1 });
    expect(getMobileBuiltinContract('Ellipsis')?.events?.onExpand).toBeDefined();

    const imageProps = contractPropsToRecord(getMobileBuiltinContract('Image')?.props);
    expect(imageProps.fit).toMatchObject({ type: 'enum', default: 'fill' });
    expect(imageProps.placeholder?.type).toBe('SchemaNode');
    expect(imageProps.fallback?.type).toBe('SchemaNode');
    expect(imageProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Image')?.events?.onContainerClick).toBeDefined();

    const pageIndicatorProps = contractPropsToRecord(
      getMobileBuiltinContract('PageIndicator')?.props,
    );
    expect(pageIndicatorProps.total).toMatchObject({
      type: 'number',
      required: true,
      default: 3,
    });
    expect(pageIndicatorProps.current).toMatchObject({
      type: 'number',
      required: true,
      default: 0,
    });
    expect(pageIndicatorProps.color?.enum).toEqual(['primary', 'white']);
    expect(pageIndicatorProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });

    const tagProps = contractPropsToRecord(getMobileBuiltinContract('Tag')?.props);
    expect(tagProps.color).toMatchObject({ type: 'any', default: 'default' });
    expect(tagProps.fill?.enum).toEqual(['solid', 'outline']);
    expect(tagProps.round).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Tag')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('Tag')?.children).toMatchObject({
      type: 'mixed',
      default: '标签',
    });

    const footerProps = contractPropsToRecord(getMobileBuiltinContract('Footer')?.props);
    expect(footerProps.links).toMatchObject({ type: 'array', default: [], setter: 'json' });
    expect(footerProps.chips).toMatchObject({ type: 'array', default: [], setter: 'json' });
    expect(footerProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Footer')?.events?.onLinkClick).toBeDefined();
  });

  it('exposes Ant Design Mobile form and text input contracts', () => {
    const formProps = contractPropsToRecord(getMobileBuiltinContract('Form')?.props);
    expect(formProps.layout?.enum).toEqual(['vertical', 'horizontal']);
    expect(formProps.mode?.enum).toEqual(['default', 'card']);
    expect(formProps.requiredMarkStyle?.enum).toEqual([
      'asterisk',
      'text-required',
      'text-optional',
      'none',
    ]);
    expect(formProps.footer?.type).toBe('SchemaNode');
    expect(formProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Form')?.events?.onFinish).toBeDefined();
    expect(getMobileBuiltinContract('Form')?.children?.type).toBe('nodes');

    const formItemProps = contractPropsToRecord(getMobileBuiltinContract('Form.Item')?.props);
    expect(formItemProps.name?.type).toBe('any');
    expect(formItemProps.label).toMatchObject({ type: 'any', setter: 'text' });
    expect(formItemProps.childElementPosition?.enum).toEqual(['normal', 'right']);
    expect(formItemProps.required).toMatchObject({ type: 'boolean', default: false });
    expect(formItemProps.rules).toMatchObject({ type: 'array', setter: 'json' });
    expect(formItemProps.valuePropName).toMatchObject({ type: 'string', default: 'value' });
    expect(getMobileBuiltinContract('Form.Item')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('Form.Item')?.children?.type).toBe('nodes');

    expect(getMobileBuiltinContract('Form.Header')?.children).toMatchObject({
      type: 'mixed',
      default: '分组标题',
    });

    const inputProps = contractPropsToRecord(getMobileBuiltinContract('Input')?.props);
    expect(inputProps.clearable).toMatchObject({ type: 'boolean', default: false });
    expect(inputProps.onlyShowClearWhenFocus).toMatchObject({ type: 'boolean', default: true });
    expect(inputProps.clearIcon?.type).toBe('SchemaNode');
    expect(inputProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Input')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('Input')?.events?.onEnterPress).toBeDefined();
    expect(getMobileBuiltinContract('Input')?.children?.type).toBe('none');

    const searchBarProps = contractPropsToRecord(getMobileBuiltinContract('SearchBar')?.props);
    expect(searchBarProps.cancelText).toMatchObject({ type: 'string', default: '取消' });
    expect(searchBarProps.clearable).toMatchObject({ type: 'boolean', default: true });
    expect(searchBarProps.clearOnCancel).toMatchObject({ type: 'boolean', default: true });
    expect(searchBarProps.showCancelButton).toMatchObject({ type: 'any', default: false });
    expect(getMobileBuiltinContract('SearchBar')?.events?.onSearch).toBeDefined();

    const switchProps = contractPropsToRecord(getMobileBuiltinContract('Switch')?.props);
    expect(switchProps.checked).toMatchObject({ type: 'boolean', default: false });
    expect(switchProps.defaultChecked).toMatchObject({ type: 'boolean', default: false });
    expect(switchProps.loading).toMatchObject({ type: 'boolean', default: false });
    expect(switchProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Switch')?.events?.onChange).toBeDefined();

    const textAreaProps = contractPropsToRecord(getMobileBuiltinContract('TextArea')?.props);
    expect(textAreaProps.rows).toMatchObject({ type: 'number', default: 2 });
    expect(textAreaProps.autoSize).toMatchObject({ type: 'any', default: false });
    expect(textAreaProps.showCount).toMatchObject({ type: 'any', default: false });
    expect(textAreaProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('TextArea')?.events?.onChange).toBeDefined();
  });

  it('exposes Ant Design Mobile selection and number input contracts', () => {
    const checkboxProps = contractPropsToRecord(getMobileBuiltinContract('Checkbox')?.props);
    expect(checkboxProps.checked).toMatchObject({ type: 'boolean', default: false });
    expect(checkboxProps.indeterminate).toMatchObject({ type: 'boolean', default: false });
    expect(checkboxProps.icon).toMatchObject({ type: 'function', setter: 'expression' });
    expect(checkboxProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Checkbox')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('Checkbox')?.children).toMatchObject({
      type: 'mixed',
      default: '选项',
    });

    const checkboxGroupProps = contractPropsToRecord(
      getMobileBuiltinContract('Checkbox.Group')?.props,
    );
    expect(checkboxGroupProps.value).toMatchObject({ type: 'array', default: [] });
    expect(checkboxGroupProps.disabled).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Checkbox.Group')?.children?.type).toBe('nodes');

    const radioProps = contractPropsToRecord(getMobileBuiltinContract('Radio')?.props);
    expect(radioProps.checked).toMatchObject({ type: 'boolean', default: false });
    expect(radioProps.indeterminate).toBeUndefined();
    expect(getMobileBuiltinContract('Radio')?.events?.onClick).toBeDefined();

    const radioGroupProps = contractPropsToRecord(getMobileBuiltinContract('Radio.Group')?.props);
    expect(radioGroupProps.defaultValue).toMatchObject({ type: 'any', default: null });
    expect(radioGroupProps.disabled).toMatchObject({ type: 'boolean', default: false });

    const checkListProps = contractPropsToRecord(getMobileBuiltinContract('CheckList')?.props);
    expect(checkListProps.multiple).toMatchObject({ type: 'boolean', default: false });
    expect(checkListProps.activeIcon?.type).toBe('SchemaNode');
    expect(checkListProps.extra).toMatchObject({ type: 'function', setter: 'expression' });
    expect(getMobileBuiltinContract('CheckList')?.children?.type).toBe('nodes');

    const checkListItemProps = contractPropsToRecord(
      getMobileBuiltinContract('CheckList.Item')?.props,
    );
    expect(checkListItemProps.value).toMatchObject({ type: 'string', required: true });
    expect(checkListItemProps.readOnly).toMatchObject({ type: 'boolean', default: false });

    const selectorProps = contractPropsToRecord(getMobileBuiltinContract('Selector')?.props);
    expect(selectorProps.options).toMatchObject({ type: 'array', required: true, default: [] });
    expect(selectorProps.showCheckMark).toMatchObject({ type: 'boolean', default: true });
    expect(selectorProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Selector')?.events?.onChange).toBeDefined();

    const rateProps = contractPropsToRecord(getMobileBuiltinContract('Rate')?.props);
    expect(rateProps.count).toMatchObject({ type: 'number', default: 5 });
    expect(rateProps.allowClear).toMatchObject({ type: 'boolean', default: true });
    expect(rateProps.allowHalf).toMatchObject({ type: 'boolean', default: false });
    expect(rateProps.character?.type).toBe('SchemaNode');

    const sliderProps = contractPropsToRecord(getMobileBuiltinContract('Slider')?.props);
    expect(sliderProps.min).toMatchObject({ type: 'number', default: 0 });
    expect(sliderProps.max).toMatchObject({ type: 'number', default: 100 });
    expect(sliderProps.range).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Slider')?.events?.onAfterChange).toBeDefined();

    const stepperProps = contractPropsToRecord(getMobileBuiltinContract('Stepper')?.props);
    expect(stepperProps.defaultValue).toMatchObject({ type: 'any', default: 0 });
    expect(stepperProps.step).toMatchObject({ type: 'number', default: 1 });
    expect(stepperProps.allowEmpty).toMatchObject({ type: 'boolean', default: false });
    expect(stepperProps.formatter).toMatchObject({ type: 'function', setter: 'expression' });
    expect(getMobileBuiltinContract('Stepper')?.events?.onChange).toBeDefined();
  });

  it('exposes Ant Design Mobile cascader and picker contracts', () => {
    const cascaderProps = contractPropsToRecord(getMobileBuiltinContract('Cascader')?.props);
    expect(cascaderProps.options).toMatchObject({ type: 'array', required: true, default: [] });
    expect(cascaderProps.visible).toMatchObject({ type: 'boolean', default: false });
    expect(cascaderProps.cancelText).toMatchObject({ type: 'any', default: '取消' });
    expect(cascaderProps.destroyOnClose).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('Cascader')?.events?.onConfirm).toBeDefined();
    expect(getMobileBuiltinContract('Cascader')?.children?.type).toBe('mixed');

    const cascaderViewProps = contractPropsToRecord(
      getMobileBuiltinContract('CascaderView')?.props,
    );
    expect(cascaderViewProps.fieldNames).toMatchObject({ type: 'object', setter: 'json' });
    expect(cascaderViewProps.loading).toMatchObject({ type: 'boolean', default: false });
    expect(cascaderViewProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('CascaderView')?.events?.onTabsChange).toBeDefined();

    const pickerProps = contractPropsToRecord(getMobileBuiltinContract('Picker')?.props);
    expect(pickerProps.columns).toMatchObject({ type: 'array', required: true, default: [] });
    expect(pickerProps.visible).toMatchObject({ type: 'boolean', default: false });
    expect(pickerProps.closeOnMaskClick).toMatchObject({ type: 'boolean', default: true });
    expect(pickerProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Picker')?.events?.onSelect).toBeDefined();

    const cascadePickerProps = contractPropsToRecord(
      getMobileBuiltinContract('CascadePicker')?.props,
    );
    expect(cascadePickerProps.options).toMatchObject({
      type: 'array',
      required: true,
      default: [],
    });

    const datePickerProps = contractPropsToRecord(getMobileBuiltinContract('DatePicker')?.props);
    expect(datePickerProps.precision?.enum).toEqual([
      'year',
      'month',
      'day',
      'hour',
      'minute',
      'second',
      'week',
      'week-day',
      'quarter',
    ]);
    expect(datePickerProps.precision).toMatchObject({ default: 'day' });
    expect(datePickerProps.filter).toMatchObject({ type: 'function', setter: 'expression' });
    expect(getMobileBuiltinContract('DatePicker')?.events?.onConfirm).toBeDefined();

    const pickerViewProps = contractPropsToRecord(getMobileBuiltinContract('PickerView')?.props);
    expect(pickerViewProps.columns).toMatchObject({ type: 'array', required: true, default: [] });
    expect(pickerViewProps.loading).toMatchObject({ type: 'boolean', default: false });
    expect(pickerViewProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('PickerView')?.children?.type).toBe('none');
  });

  it('exposes Ant Design Mobile segmented, steps and watermark contracts', () => {
    const segmentedProps = contractPropsToRecord(getMobileBuiltinContract('Segmented')?.props);
    expect(segmentedProps.options).toMatchObject({ type: 'array', default: [], setter: 'json' });
    expect(segmentedProps.block).toMatchObject({ type: 'boolean', default: false });
    expect(segmentedProps.disabled).toMatchObject({ type: 'boolean', default: false });
    expect(segmentedProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('Segmented')?.events?.onChange).toBeDefined();

    const stepsProps = contractPropsToRecord(getMobileBuiltinContract('Steps')?.props);
    expect(stepsProps.current).toMatchObject({ type: 'number', default: 0 });
    expect(stepsProps.direction?.enum).toEqual(['horizontal', 'vertical']);
    expect(stepsProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Steps')?.children?.type).toBe('nodes');

    const stepProps = contractPropsToRecord(getMobileBuiltinContract('Steps.Step')?.props);
    expect(stepProps.title).toMatchObject({ type: 'any', setter: 'text' });
    expect(stepProps.description).toMatchObject({ type: 'any', setter: 'textarea' });
    expect(stepProps.icon?.type).toBe('SchemaNode');
    expect(stepProps.status?.enum).toEqual(['wait', 'process', 'finish', 'error']);

    const waterMarkProps = contractPropsToRecord(getMobileBuiltinContract('WaterMark')?.props);
    expect(waterMarkProps.fullPage).toMatchObject({ type: 'boolean', default: true });
    expect(waterMarkProps.rotate).toMatchObject({ type: 'number', default: -22 });
    expect(waterMarkProps.fontColor).toMatchObject({
      type: 'string',
      default: 'rgba(0,0,0,.15)',
      setter: 'color',
    });
    expect(waterMarkProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
  });

  it('exposes Ant Design Mobile interactive data-display contracts', () => {
    const listProps = contractPropsToRecord(getMobileBuiltinContract('List')?.props);
    expect(listProps.mode?.enum).toEqual(['default', 'card']);
    expect(listProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('List')?.children?.type).toBe('nodes');

    const listItemProps = contractPropsToRecord(getMobileBuiltinContract('List.Item')?.props);
    expect(listItemProps.prefix?.type).toBe('SchemaNode');
    expect(listItemProps.extra?.type).toBe('SchemaNode');
    expect(listItemProps.disabled).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('List.Item')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('List.Item')?.children?.type).toBe('mixed');

    const collapseProps = contractPropsToRecord(getMobileBuiltinContract('Collapse')?.props);
    expect(collapseProps.accordion).toMatchObject({ type: 'boolean', default: false });
    expect(collapseProps.arrowIcon?.type).toBe('SchemaNode');
    expect(getMobileBuiltinContract('Collapse')?.events?.onChange).toBeDefined();
    expect(getMobileBuiltinContract('Collapse')?.children?.type).toBe('nodes');

    const collapsePanelProps = contractPropsToRecord(
      getMobileBuiltinContract('Collapse.Panel')?.props,
    );
    expect(collapsePanelProps.key).toMatchObject({ type: 'string', required: true });
    expect(collapsePanelProps.title).toMatchObject({ type: 'any', required: true });
    expect(collapsePanelProps.disabled).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Collapse.Panel')?.events?.onClick).toBeDefined();

    const floatingPanelProps = contractPropsToRecord(
      getMobileBuiltinContract('FloatingPanel')?.props,
    );
    expect(floatingPanelProps.anchors).toMatchObject({
      type: 'array',
      required: true,
      default: [100, 300],
    });
    expect(floatingPanelProps.placement?.enum).toEqual(['bottom', 'top']);
    expect(floatingPanelProps.style?.setter).toMatchObject({
      type: 'object',
      layout: 'compactObject',
    });
    expect(getMobileBuiltinContract('FloatingPanel')?.events?.onHeightChange).toBeDefined();
    expect(getMobileBuiltinContract('FloatingPanel')?.children?.type).toBe('nodes');

    const imageViewerProps = contractPropsToRecord(getMobileBuiltinContract('ImageViewer')?.props);
    expect(imageViewerProps.visible).toMatchObject({ type: 'boolean', default: false });
    expect(imageViewerProps.maxZoom).toMatchObject({ type: 'any', default: 3 });
    expect(getMobileBuiltinContract('ImageViewer')?.events?.onClose).toBeDefined();
    expect(getMobileBuiltinContract('ImageViewer')?.events?.afterClose).toBeDefined();
    expect(getMobileBuiltinContract('ImageViewer')?.children?.type).toBe('none');

    const imageViewerMultiProps = contractPropsToRecord(
      getMobileBuiltinContract('ImageViewer.Multi')?.props,
    );
    expect(imageViewerMultiProps.images).toMatchObject({
      type: 'array',
      default: [],
      setter: 'json',
    });
    expect(imageViewerMultiProps.defaultIndex).toMatchObject({ type: 'number', default: 0 });
    expect(getMobileBuiltinContract('ImageViewer.Multi')?.events?.onIndexChange).toBeDefined();

    const infiniteScrollProps = contractPropsToRecord(
      getMobileBuiltinContract('InfiniteScroll')?.props,
    );
    expect(infiniteScrollProps.hasMore).toMatchObject({
      type: 'boolean',
      required: true,
      default: true,
    });
    expect(infiniteScrollProps.threshold).toMatchObject({ type: 'number', default: 250 });
    expect(infiniteScrollProps.loadMore).toMatchObject({ type: 'function', required: true });
    expect(getMobileBuiltinContract('InfiniteScroll')?.children?.type).toBe('mixed');

    const swiperProps = contractPropsToRecord(getMobileBuiltinContract('Swiper')?.props);
    expect(swiperProps.defaultIndex).toMatchObject({ type: 'number', default: 0 });
    expect(swiperProps.direction?.enum).toEqual(['horizontal', 'vertical']);
    expect(swiperProps.autoplay?.enum).toEqual([false, true, 'reverse']);
    expect(swiperProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });
    expect(getMobileBuiltinContract('Swiper')?.events?.onIndexChange).toBeDefined();
    expect(getMobileBuiltinContract('Swiper')?.children?.type).toBe('nodes');

    expect(getMobileBuiltinContract('Swiper.Item')?.events?.onClick).toBeDefined();
    expect(getMobileBuiltinContract('Swiper.Item')?.children?.type).toBe('nodes');
  });

  it('exposes Ant Design Mobile feedback contracts', () => {
    const actionSheetProps = contractPropsToRecord(getMobileBuiltinContract('ActionSheet')?.props);
    expect(actionSheetProps.actions).toMatchObject({ type: 'array', default: [] });
    expect(actionSheetProps.visible).toMatchObject({ type: 'boolean', default: false });
    expect(actionSheetProps.safeArea).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('ActionSheet')?.events?.onAction).toBeDefined();

    const dialogProps = contractPropsToRecord(getMobileBuiltinContract('Dialog')?.props);
    expect(dialogProps.closeOnMaskClick).toMatchObject({ type: 'boolean', default: false });
    expect(dialogProps.disableBodyScroll).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('Dialog')?.events?.onAction).toBeDefined();

    const modalProps = contractPropsToRecord(getMobileBuiltinContract('Modal')?.props);
    expect(modalProps.showCloseButton).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('Modal')?.children?.type).toBe('none');

    const maskProps = contractPropsToRecord(getMobileBuiltinContract('Mask')?.props);
    expect(maskProps.visible).toMatchObject({ type: 'boolean', default: true });
    expect(maskProps.color).toMatchObject({ type: 'any', default: 'black' });
    expect(maskProps.style?.setter).toMatchObject({ type: 'object', layout: 'compactObject' });

    const popupProps = contractPropsToRecord(getMobileBuiltinContract('Popup')?.props);
    expect(popupProps.position?.enum).toEqual(['bottom', 'top', 'left', 'right']);
    expect(popupProps.mask).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('Popup')?.children?.type).toBe('nodes');

    const popoverProps = contractPropsToRecord(getMobileBuiltinContract('Popover')?.props);
    expect(popoverProps.placement?.default).toBe('top');
    expect(popoverProps.mode?.enum).toEqual(['light', 'dark']);
    expect(getMobileBuiltinContract('Popover')?.events?.onVisibleChange).toBeDefined();

    const emptyProps = contractPropsToRecord(getMobileBuiltinContract('Empty')?.props);
    expect(emptyProps.description).toMatchObject({ type: 'any', setter: 'textarea' });
    expect(emptyProps.imageStyle).toMatchObject({ type: 'object', setter: 'json' });

    const errorBlockProps = contractPropsToRecord(getMobileBuiltinContract('ErrorBlock')?.props);
    expect(errorBlockProps.status?.enum).toEqual(['default', 'disconnected', 'empty', 'busy']);
    expect(errorBlockProps.fullPage).toMatchObject({ type: 'boolean', default: false });

    const resultProps = contractPropsToRecord(getMobileBuiltinContract('Result')?.props);
    expect(resultProps.status?.enum).toEqual(['success', 'error', 'info', 'waiting', 'warning']);
    expect(resultProps.icon?.type).toBe('SchemaNode');

    const progressBarProps = contractPropsToRecord(getMobileBuiltinContract('ProgressBar')?.props);
    expect(progressBarProps.percent).toMatchObject({ type: 'number', default: 0 });
    expect(progressBarProps.rounded).toMatchObject({ type: 'boolean', default: true });

    const progressCircleProps = contractPropsToRecord(
      getMobileBuiltinContract('ProgressCircle')?.props,
    );
    expect(progressCircleProps.percent).toMatchObject({ type: 'number', default: 0 });
    expect(getMobileBuiltinContract('ProgressCircle')?.children?.type).toBe('mixed');

    const pullToRefreshProps = contractPropsToRecord(
      getMobileBuiltinContract('PullToRefresh')?.props,
    );
    expect(pullToRefreshProps.threshold).toMatchObject({ type: 'number', default: 60 });
    expect(pullToRefreshProps.onRefresh).toMatchObject({ type: 'function', required: true });
    expect(getMobileBuiltinContract('PullToRefresh')?.children?.type).toBe('nodes');

    const skeletonProps = contractPropsToRecord(getMobileBuiltinContract('Skeleton')?.props);
    expect(skeletonProps.animated).toMatchObject({ type: 'boolean', default: false });

    const swipeActionProps = contractPropsToRecord(getMobileBuiltinContract('SwipeAction')?.props);
    expect(swipeActionProps.closeOnAction).toMatchObject({ type: 'boolean', default: true });
    expect(swipeActionProps.rightActions).toMatchObject({ type: 'array', default: [] });
    expect(getMobileBuiltinContract('SwipeAction')?.events?.onActionsReveal).toBeDefined();

    const toastProps = contractPropsToRecord(getMobileBuiltinContract('Toast')?.props);
    expect(toastProps.duration).toMatchObject({ type: 'number', default: 2000 });
    expect(toastProps.position?.enum).toEqual(['top', 'bottom', 'center']);
    expect(getMobileBuiltinContract('Toast')?.children?.type).toBe('none');
  });

  it('exposes Ant Design Mobile guidance and other contracts', () => {
    const badgeProps = contractPropsToRecord(getMobileBuiltinContract('Badge')?.props);
    expect(badgeProps.bordered).toMatchObject({ type: 'boolean', default: false });
    expect(badgeProps.color).toMatchObject({ type: 'string', setter: 'color' });
    expect(getMobileBuiltinContract('Badge')?.children?.type).toBe('nodes');

    const noticeBarProps = contractPropsToRecord(getMobileBuiltinContract('NoticeBar')?.props);
    expect(noticeBarProps.color?.enum).toEqual(['default', 'alert', 'error', 'info', 'success']);
    expect(noticeBarProps.closeable).toMatchObject({ type: 'boolean', default: false });
    expect(noticeBarProps.shape?.enum).toEqual(['rectangular', 'neutral', 'rounded']);
    expect(getMobileBuiltinContract('NoticeBar')?.events?.onClose).toBeDefined();

    const configProviderProps = contractPropsToRecord(
      getMobileBuiltinContract('ConfigProvider')?.props,
    );
    expect(configProviderProps.locale).toMatchObject({ type: 'object', setter: 'json' });
    expect(configProviderProps.result).toMatchObject({ type: 'object', setter: 'json' });
    expect(configProviderProps.getContainer?.type).toBe('any');
    expect(getMobileBuiltinContract('ConfigProvider')?.children?.type).toBe('nodes');
  });

  it('exposes Ant Design Mobile experimental contracts', () => {
    const calendarProps = contractPropsToRecord(getMobileBuiltinContract('Calendar')?.props);
    expect(calendarProps.selectionMode?.enum).toEqual(['single', 'range']);
    expect(calendarProps.weekStartsOn?.enum).toEqual(['Monday', 'Sunday']);
    expect(calendarProps.allowClear).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('Calendar')?.events?.onPageChange).toBeDefined();

    const calendarPickerProps = contractPropsToRecord(
      getMobileBuiltinContract('CalendarPicker')?.props,
    );
    expect(calendarPickerProps.visible).toMatchObject({ type: 'boolean', default: true });
    expect(calendarPickerProps.confirmText).toMatchObject({ type: 'string', default: '确认' });
    expect(getMobileBuiltinContract('CalendarPicker')?.events?.onConfirm).toBeDefined();

    const dropdownProps = contractPropsToRecord(getMobileBuiltinContract('Dropdown')?.props);
    expect(dropdownProps.closeOnMaskClick).toMatchObject({ type: 'boolean', default: true });
    expect(getMobileBuiltinContract('Dropdown')?.children?.type).toBe('nodes');

    const dropdownItemProps = contractPropsToRecord(
      getMobileBuiltinContract('Dropdown.Item')?.props,
    );
    expect(dropdownItemProps.key).toMatchObject({ type: 'string', required: true });
    expect(dropdownItemProps.highlight).toMatchObject({ type: 'boolean', default: false });

    const floatingBubbleProps = contractPropsToRecord(
      getMobileBuiltinContract('FloatingBubble')?.props,
    );
    expect(floatingBubbleProps.axis?.enum).toEqual(['x', 'y', 'xy', 'lock']);
    expect(floatingBubbleProps.defaultOffset).toMatchObject({
      type: 'object',
      default: { x: 0, y: 0 },
    });
    expect(getMobileBuiltinContract('FloatingBubble')?.events?.onOffsetChange).toBeDefined();

    const imageUploaderProps = contractPropsToRecord(
      getMobileBuiltinContract('ImageUploader')?.props,
    );
    expect(imageUploaderProps.upload).toMatchObject({ type: 'function', required: true });
    expect(imageUploaderProps.maxCount).toMatchObject({ type: 'number', default: 0 });
    expect(imageUploaderProps.imageFit?.enum).toEqual([
      'contain',
      'cover',
      'fill',
      'none',
      'scale-down',
    ]);
    expect(getMobileBuiltinContract('ImageUploader')?.events?.onPreview).toBeDefined();

    const numberKeyboardProps = contractPropsToRecord(
      getMobileBuiltinContract('NumberKeyboard')?.props,
    );
    expect(numberKeyboardProps.closeOnConfirm).toMatchObject({
      type: 'boolean',
      default: true,
    });
    expect(numberKeyboardProps.randomOrder).toMatchObject({ type: 'boolean', default: false });
    expect(getMobileBuiltinContract('NumberKeyboard')?.events?.onInput).toBeDefined();

    const passcodeProps = contractPropsToRecord(getMobileBuiltinContract('PasscodeInput')?.props);
    expect(passcodeProps.length).toMatchObject({ type: 'number', default: 6 });
    expect(passcodeProps.inputMode?.enum).toEqual(['numeric', 'text']);
    expect(passcodeProps.keyboard?.type).toBe('SchemaNode');

    const resultPageProps = contractPropsToRecord(getMobileBuiltinContract('ResultPage')?.props);
    expect(resultPageProps.status?.enum).toEqual([
      'success',
      'error',
      'info',
      'waiting',
      'warning',
    ]);
    expect(resultPageProps.details).toMatchObject({ type: 'array', setter: 'json' });
    expect(getMobileBuiltinContract('ResultPage')?.children?.type).toBe('nodes');
    expect(getMobileBuiltinContract('ResultPage.Card')?.children?.type).toBe('nodes');

    const treeSelectProps = contractPropsToRecord(getMobileBuiltinContract('TreeSelect')?.props);
    expect(treeSelectProps.options).toMatchObject({ type: 'array', default: [] });
    expect(treeSelectProps.fieldNames).toMatchObject({ type: 'object', default: {} });
    expect(getMobileBuiltinContract('TreeSelect')?.events?.onChange).toBeDefined();

    const virtualInputProps = contractPropsToRecord(
      getMobileBuiltinContract('VirtualInput')?.props,
    );
    expect(virtualInputProps.value).toMatchObject({ type: 'string', default: '' });
    expect(virtualInputProps.clearable).toMatchObject({ type: 'boolean', default: false });
    expect(virtualInputProps.cursor).toMatchObject({
      type: 'object',
      default: { movable: false },
    });
    expect(getMobileBuiltinContract('VirtualInput')?.events?.onClear).toBeDefined();
  });
});
