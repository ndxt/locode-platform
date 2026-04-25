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
import {
  Children,
  forwardRef,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useMemo,
  type ReactNode,
} from 'react';
import CodeEditor from './CodeEditor';
import DictListSelect from './DictListSelect';
import DictSelect from './DictSelect';
import Expression from './Expression';
import IconSelect from './IconSelect';
import ModuleSelect from './ModuleSelect';
import MonacoEditor from './MonacoEditor';
import PageSelect from './PageSelect';
import ResourceSelect from './ResourceSelect';
import RoleSelect from './RoleSelect';
import RuleSelect from './RuleSelect';
import TreeSelect from './TreeSelect';
import type { FormItemConfig, FormRef, SmartFormProps } from './types';
import UnitSelect from './UnitSelect';
import Upload from './Upload';
import UserSelect from './UserSelect';

const { RangePicker } = DatePicker;
const { TextArea, Password } = Input;
const { Group: RadioGroup } = Radio;
const { Group: CheckboxGroup } = Checkbox;

const BUILTIN_WIDGETS: Record<string, React.ComponentType<any>> = {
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
  CodeEditor,
  DictListSelect,
  DictSelect,
  Expression,
  IconSelect,
  ModuleSelect,
  MonacoEditor,
  PageSelect,
  ResourceSelect,
  RoleSelect,
  RuleSelect,
  Button,
  TreeSelect,
  UnitSelect,
  Upload,
  UserSelect,
};

function getValuePropName(type?: string): 'value' | 'checked' {
  return type === 'Switch' || type === 'Radio' || type === 'Checkbox' ? 'checked' : 'value';
}

function getWidgetProperty(item: FormItemConfig): Record<string, unknown> {
  const property = item.property ?? {};
  if (item.type !== 'Switch') return property;

  const { checkedValue: _checkedValue, unCheckedValue: _unCheckedValue, ...rest } = property;
  return rest;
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

function normalizeChildKey(key: string): string {
  return key.replace(/^\.\$/, '').replace(/^\./, '');
}

function buildRules(item: FormItemConfig, formData: Record<string, unknown>) {
  const validate = item.validate;
  if (!validate) return undefined;

  if (validate === true) {
    return [{ required: true, message: `${String(item.label ?? '')}不能为空` }];
  }

  if (typeof validate !== 'function') return undefined;

  return [
    {
      validator: async (_: unknown, value: unknown) => {
        const result = await validate(value, formData);
        if (result === false) {
          return Promise.reject(new Error(`${String(item.label ?? '')}校验失败`));
        }
        if (typeof result === 'string') {
          return Promise.reject(new Error(result));
        }
        return Promise.resolve();
      },
    },
  ];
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
      } else {
        ordered.push({ node: child });
      }
    });

    return { keyed, ordered };
  }, [children]);
}

const Form = forwardRef<FormRef, SmartFormProps>(function Form(
  { items = [], data = {}, onChange, widgets = {}, children, ...restProps },
  ref,
) {
  const [form] = AntForm.useForm();
  const formData = data ?? {};
  const formItems = useMemo(() => items.filter(Boolean) as FormItemConfig[], [items]);
  const childMap = useChildrenMap(children);
  const mergedWidgets = useMemo(() => ({ ...BUILTIN_WIDGETS, ...widgets }), [widgets]);
  const usedChildKeys = new Set<string>();

  useEffect(() => {
    form.setFieldsValue(formData);
  }, [form, formData]);

  useImperativeHandle(
    ref,
    () => ({
      form,
      validate: async () => (await form.validateFields()) as Record<string, unknown>,
      reset: () => form.resetFields(),
    }),
    [form],
  );

  const renderContent = (item: FormItemConfig): ReactNode => {
    const key = String(item.key ?? '');
    const matchedChild = key ? childMap.keyed.get(key) : undefined;
    if (matchedChild) {
      usedChildKeys.add(key);
      return matchedChild;
    }

    if (item.readonly) {
      return <span>{String(formData[item.key ?? ''] ?? '')}</span>;
    }

    if (item.type === 'Button') {
      const { text = '搜索', ...buttonProps } = item.property ?? {};
      return <Button {...buttonProps}>{String(text)}</Button>;
    }

    if (!item.type) return null;

    const Widget = mergedWidgets[item.type];
    if (!Widget) return null;

    const property = getWidgetProperty(item);
    return <Widget {...property}>{(property.text ?? null) as ReactNode}</Widget>;
  };

  const renderItem = (item: FormItemConfig, index: number) => {
    const content = renderContent(item);
    if (!content) return null;

    const rules = buildRules(item, formData);
    const shouldBind = !!item.key && item.type !== 'Button';
    const switchValueConfig = getSwitchValueConfig(item);

    return (
      <AntForm.Item
        key={`${String(item.key)}-${index}`}
        label={item.label}
        {...(switchValueConfig ? {} : { valuePropName: getValuePropName(item.type) })}
        {...(switchValueConfig
          ? {
              getValueProps: (value: unknown) => ({
                checked: value === switchValueConfig.checkedValue,
              }),
              normalize: (checked: boolean) =>
                checked ? switchValueConfig.checkedValue : switchValueConfig.unCheckedValue,
            }
          : {})}
        {...(item.attrs ?? {})}
        {...(shouldBind ? { name: item.key } : {})}
        {...(rules ? { rules } : {})}
      >
        {content}
      </AntForm.Item>
    );
  };

  return (
    <AntForm
      form={form}
      {...restProps}
      onValuesChange={(changedValues, allValues) => {
        onChange?.({
          ...formData,
          ...(allValues ?? {}),
          ...(changedValues ?? {}),
        });
      }}
    >
      {formItems.map(renderItem)}
      {childMap.ordered.map(({ key, node }, index) => {
        if (key && usedChildKeys.has(key)) return null;
        if (!node) return null;
        return <AntForm.Item key={`child-${key ?? index}`}>{node}</AntForm.Item>;
      })}
    </AntForm>
  );
});

export default Form;
