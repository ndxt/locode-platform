import Select from 'antd/es/select';
import { useId } from 'react';

export const filterSelectTheme = { components: { Select: { optionSelectedFontWeight: 400 } } };

export function SelectField({
  name,
  label,
  value,
  options,
  onChange,
  size = 'small',
  placeholder = `选择${label}`,
  allowClear = true,
  className = 'select-field',
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  size?: 'small' | 'middle';
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id}>{label}</label>
      <Select
        id={id}
        aria-label={label}
        size={size}
        allowClear={allowClear}
        placeholder={placeholder}
        options={options}
        value={value || undefined}
        onChange={(next) => onChange(next ?? '')}
        notFoundContent="暂无选项"
      />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
