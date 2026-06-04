import {
  Button,
  Checkbox,
  DatePicker,
  Form as AntForm,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
} from 'antd';
import { ExpressionDialog as Expression } from '@shenbi/expression-tools';
import { MonacoContent } from '@shenbi/monaco-tools';
import {
  Children,
  forwardRef,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useMemo,
  type ComponentType,
  type ReactNode,
} from 'react';
import CodeEditor from './CodeEditor';
import DictListSelect from './DictListSelect';
import DictSelect from './DictSelect';
import IconSelect from './IconSelect';
import ModuleSelect from './ModuleSelect';
import PageSelect from './PageSelect';
import ResourceSelect from './ResourceSelect';
import RoleSelect from './RoleSelect';
import RuleSelect from './RuleSelect';
import TreeSelect from './TreeSelect';
import type { FormItemConfig, FormRef, SmartFormProps } from './types';
import UnitSelect from './UnitSelect';
import Upload from './Upload';
import UserSelect from './UserSelect';

type WidgetComponent = ComponentType<Record<string, unknown>>;

const { RangePicker } = DatePicker;
const { TextArea, Password } = Input;
const { Group: RadioGroup } = Radio;
const { Group: CheckboxGroup } = Checkbox;

const BUILTIN_WIDGETS = {
  Input,
  InputNumber,
  InputPassword: Password,
  Select,
  DatePicker,
  RangePicker,
  Textarea: TextArea,
  Switch,
  Radio,
  RadioGroup,
  Checkbox,
  CheckboxGroup,
  Button,
  CodeEditor,
  DictListSelect,
  DictSelect,
  Expression,
  IconSelect,
  ModuleSelect,
  MonacoContent,
  PageSelect,
  ResourceSelect,
  RoleSelect,
  RuleSelect,
  TreeSelect,
  UnitSelect,
  Upload,
  UserSelect,
} as unknown as Record<string, WidgetComponent>;

function normalizeChildKey(key: string): string {
  return key.replace(/^\.\$/, '').replace(/^\./, '');
}

function getValuePropName(type?: string): 'value' | 'checked' {
  return type === 'Switch' || type === 'Radio' || type === 'Checkbox' ? 'checked' : 'value';
}

function getWidgetProperty(item: FormItemConfig): Record<string, unknown> {
  const property = { ...(item.property ?? {}) };
  if (item.type !== 'Switch') return property;

  delete property.checkedValue;
  delete property.unCheckedValue;
  return property;
}

function getSwitchValueConfig(item: FormItemConfig) {
  const property = item.property ?? {};
  if (
    item.type !== 'Switch' ||
    (property.checkedValue === undefined && property.unCheckedValue === undefined)
  ) {
    return null;
  }

  return {
    checkedValue: property.checkedValue ?? true,
    unCheckedValue: property.unCheckedValue ?? false,
  };
}

function isControlItem(item: FormItemConfig): boolean {
  return Boolean(item.key && !item.readonly && item.type !== 'Button');
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.filter(Boolean).join('，');
  return String(value ?? '');
}

function useChildrenMap(children: ReactNode) {
  return useMemo(() => {
    const keyed = new Map<string, ReactNode>();
    const ordered: Array<{ key?: string; node: ReactNode }> = [];

    Children.toArray(children).forEach((child) => {
      if (isValidElement(child) && child.key !== null) {
        const key = normalizeChildKey(String(child.key));
        keyed.set(key, child);
        ordered.push({ key, node: child });
        return;
      }
      ordered.push({ node: child });
    });

    return { keyed, ordered };
  }, [children]);
}

function buildRules(item: FormItemConfig, getFormData: () => Record<string, unknown>) {
  const { key, label, validate } = item;
  if (!key || !validate) return undefined;

  const message = `${String(label ?? '')}不能为空`;
  if (validate === true) return [{ required: true, message }];
  if (typeof validate !== 'function') return undefined;

  return [
    { required: true, message },
    {
      validator: async (_rule: unknown, value: unknown) => {
        try {
          const result = await validate(value, getFormData());
          if (result === false) return Promise.reject(new Error(`${String(label ?? '')}校验失败`));
          if (typeof result === 'string') return Promise.reject(new Error(result));
          return Promise.resolve();
        } catch (error: unknown) {
          return Promise.reject(error);
        }
      },
    },
  ];
}

function getValueBindingProps(item: FormItemConfig) {
  const switchValueConfig = getSwitchValueConfig(item);
  if (!switchValueConfig) return { valuePropName: getValuePropName(item.type) };

  return {
    getValueProps: (value: unknown) => ({
      checked: value === switchValueConfig.checkedValue,
    }),
    normalize: (checked: boolean) =>
      checked ? switchValueConfig.checkedValue : switchValueConfig.unCheckedValue,
  };
}

function readChangeValue(item: FormItemConfig, args: unknown[]): unknown {
  const value = args[0] as { target?: { checked?: boolean; value?: unknown } } | undefined;
  if (value?.target) {
    return item.type === 'Checkbox' || item.type === 'Switch'
      ? value.target.checked
      : value.target.value;
  }

  const switchValueConfig = getSwitchValueConfig(item);
  if (switchValueConfig && typeof args[0] === 'boolean') {
    return args[0] ? switchValueConfig.checkedValue : switchValueConfig.unCheckedValue;
  }

  return args[0];
}

const Form = forwardRef<FormRef, SmartFormProps>(function Form(
  { items = [], data = {}, onChange, widgets = {}, children, onFinish, ...restProps },
  ref,
) {
  const [form] = AntForm.useForm();
  const formData = data ?? {};
  const formItems = useMemo(() => items.filter(Boolean) as FormItemConfig[], [items]);
  const childMap = useChildrenMap(children);
  const mergedWidgets = useMemo(
    () => ({ ...BUILTIN_WIDGETS, ...(widgets as unknown as Record<string, WidgetComponent>) }),
    [widgets],
  );
  const usedChildKeys = useMemo(
    () => new Set(formItems.map((item) => String(item.key ?? '')).filter(Boolean)),
    [formItems],
  );

  useEffect(() => {
    form.setFieldsValue(formData);
  }, [form, formData]);

  useImperativeHandle(
    ref,
    () => ({
      form,
      validate: async () => {
        const values = await form.validateFields();
        return { ...formData, ...values };
      },
      reset: () => form.resetFields(),
    }),
    [form, formData],
  );

  const getFormData = (values: Record<string, unknown> = {}) => ({
    ...formData,
    ...form.getFieldsValue(),
    ...values,
  });

  const renderContent = (item: FormItemConfig): ReactNode => {
    const key = String(item.key ?? '');
    const matchedChild = key ? childMap.keyed.get(key) : undefined;
    if (matchedChild) return matchedChild;

    if (item.readonly) return <span>{formatValue(formData[key])}</span>;
    if (item.type === 'Button') {
      const { text = '搜索', ...buttonProps } = item.property ?? {};
      return <Button {...buttonProps}>{text as ReactNode}</Button>;
    }
    if (!item.type) return null;

    const Widget = mergedWidgets[item.type];
    if (!Widget) return null;

    const { text, children: propertyChildren, ...property } = getWidgetProperty(item);
    const propertyOnChange = property.onChange;
    if (item.key && typeof propertyOnChange === 'function') {
      property.onChange = (...args: unknown[]) => {
        const key = String(item.key ?? '');
        const nextData = getFormData({ [key]: readChangeValue(item, args) });
        (propertyOnChange as (...payload: unknown[]) => void)(nextData, ...args);
      };
    }

    return <Widget {...property}>{(text ?? propertyChildren ?? null) as ReactNode}</Widget>;
  };

  const renderItem = (item: FormItemConfig, index: number) => {
    const key = String(item.key ?? index);
    const content = renderContent(item);
    if (!content) return null;

    const control = isControlItem(item);
    const controlProps = control
      ? ({
          name: item.key,
          rules: buildRules(item, () => ({ ...formData, ...form.getFieldsValue() })),
          ...getValueBindingProps(item),
        } as Record<string, unknown>)
      : {};

    return (
      <AntForm.Item
        key={`${key}-${index}`}
        {...(item.attrs ?? {})}
        label={item.label}
        {...controlProps}
      >
        {content}
      </AntForm.Item>
    );
  };

  return (
    <AntForm
      {...restProps}
      form={form}
      initialValues={formData}
      onValuesChange={(_, values) => onChange?.({ ...formData, ...values })}
      onFinish={(values) => {
        const nextData = getFormData(values);
        onChange?.(nextData);
        onFinish?.(nextData);
      }}
    >
      {formItems.map(renderItem)}
      {childMap.ordered.map(({ key, node }, index) => {
        if (key && usedChildKeys.has(key)) return null;
        return node ? <AntForm.Item key={`child-${key ?? index}`}>{node}</AntForm.Item> : null;
      })}
    </AntForm>
  );
});

export default Form;
