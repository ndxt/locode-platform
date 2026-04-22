import { Button, Checkbox, DatePicker, Form as AntForm, Input, InputNumber, Radio, Select, Switch } from 'antd';
import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import type { FormRef } from './types';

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
  Button,
};

function getValuePropName(type?: string): 'value' | 'checked' {
  if (type === 'Switch' || type === 'Radio' || type === 'Checkbox') {
    return 'checked';
  }
  return 'value';
}

function buildRule(item: any, formData: Record<string, unknown>): any[] | undefined {
  const validate = item?.validate;
  if (!validate) {
    return undefined;
  }

  if (validate === true) {
    return [{ required: true, message: `${String(item?.label ?? '')}不能为空` }];
  }

  if (typeof validate !== 'function') {
    return undefined;
  }

  return [
    {
      validator: async (_: unknown, value: unknown) => {
        const result = await validate(value, formData);
        if (result === true || result === undefined || result === null) {
          return Promise.resolve();
        }
        if (typeof result === 'string') {
          return Promise.reject(new Error(result));
        }
        if (result === false) {
          return Promise.reject(new Error(`${String(item?.label ?? '')}校验失败`));
        }
        return Promise.resolve();
      },
    },
  ];
}

const Form = forwardRef<FormRef, any>(function Form(
  { items = [], data = {}, onChange, widgets = {}, ...restProps },
  ref,
) {
  const [form] = AntForm.useForm();

  useEffect(() => {
    form.setFieldsValue((data ?? {}) as object);
  }, [data, form]);

  useImperativeHandle(
    ref,
    () => ({
      form,
      validate: async () => (await form.validateFields()) as Record<string, unknown>,
      reset: () => form.resetFields(),
    }),
    [form],
  );

  const mergedWidgets = useMemo(() => ({ ...BUILTIN_WIDGETS, ...(widgets as object) }), [widgets]);

  return (
    <AntForm
      form={form}
      {...restProps}
      onValuesChange={(changedValues: any, allValues: any) => {
        const next = {
          ...((data ?? {}) as Record<string, unknown>),
          ...(allValues ?? {}),
          ...(changedValues ?? {}),
        };
        onChange?.(next);
      }}
    >
      {(items as any[]).map((item, index) => {
        if (!item) {
          return null;
        }

        const widgetType = item.type as string | undefined;
        const property = (item.property ?? {}) as Record<string, unknown>;
        const Widget = widgetType ? (mergedWidgets as Record<string, any>)[widgetType] : undefined;

        const content = item.readonly
          ? <span>{String((data as any)?.[item.key] ?? '')}</span>
          : widgetType === 'Button'
            ? <Button {...property}>{String((property as any).text ?? '搜索')}</Button>
            : Widget
              ? <Widget {...property}>{(property as any).text as React.ReactNode}</Widget>
              : null;

        return (
          <AntForm.Item
            key={`${String(item.key)}-${index}`}
            name={item.key}
            label={item.label}
            valuePropName={getValuePropName(widgetType)}
            rules={buildRule(item, (data ?? {}) as Record<string, unknown>)}
            {...(item.attrs ?? {})}
          >
            {content}
          </AntForm.Item>
        );
      })}
    </AntForm>
  );
});

export default Form;
