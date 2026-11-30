import Select from 'antd/es/select';
import { useId, useState } from 'react';
import type { Dim, Facets } from './types';

export function FacetTagSelect({
  name,
  label,
  initial,
  items,
  loading,
  size = 'large',
  placeholder = '输入或选择',
  value,
  onChange,
}: {
  name: Dim;
  label: string;
  initial?: string[];
  items: Pick<Facets[Dim][number], 'value' | 'label'>[] | undefined;
  loading: boolean;
  size?: 'large' | 'middle' | 'small';
  placeholder?: string;
  value?: string[];
  onChange?: (value: string[]) => void;
}) {
  const id = useId();
  const [localValue, setLocalValue] = useState(initial ?? []);
  const selection = value ?? localValue;

  return (
    <div className="facet-tag-select">
      <label htmlFor={id}>{label}</label>
      <Select
        id={id}
        aria-label={label}
        mode="multiple"
        size={size}
        value={selection}
        onChange={onChange ?? setLocalValue}
        placeholder={placeholder}
        showSearch={{ optionFilterProp: ['label', 'value'] }}
        allowClear
        maxTagCount="responsive"
        placement="bottomLeft"
        getPopupContainer={(trigger) => trigger.parentElement ?? trigger}
        loading={loading}
        notFoundContent={loading ? '正在加载标签…' : items ? '没有匹配的标签' : '标签暂不可用'}
        options={items ?? []}
      />
      <input type="hidden" name={name} value={selection.join(',')} />
    </div>
  );
}
