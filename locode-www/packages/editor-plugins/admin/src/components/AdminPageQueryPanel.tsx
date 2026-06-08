import type { ChangeEvent } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import type { AdminPageQueryField, AdminPageQueryValues } from '../types';

interface AdminPageQueryPanelProps {
  fields: AdminPageQueryField[];
  values: AdminPageQueryValues;
  loading: boolean;
  onChange: (key: string, value: string) => void;
  onSearch: () => void;
  onReset: () => void;
}

export function AdminPageQueryPanel({
  fields,
  values,
  loading,
  onChange,
  onSearch,
  onReset,
}: AdminPageQueryPanelProps) {
  if (fields.length === 0) {
    return null;
  }

  const handleChange =
    (key: string) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      onChange(key, event.target.value);
    };

  return (
    <section className="admin-query-list" aria-label="admin 查询条件">
      <div className="admin-query__fields">
        {fields.map((field) => (
          <label key={field.key} className="admin-query__field">
            <span>{field.label}</span>
            {field.type === 'select' ? (
              <select value={values[field.key] ?? ''} onChange={handleChange(field.key)}>
                {(field.options ?? []).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={values[field.key] ?? ''}
                placeholder={field.placeholder}
                onChange={handleChange(field.key)}
              />
            )}
          </label>
        ))}
      </div>
      <div className="admin-query__actions">
        <button type="button" onClick={onSearch} disabled={loading}>
          <Search size={14} />
          查询
        </button>
        <button type="button" onClick={onReset} disabled={loading}>
          <RotateCcw size={14} />
          重置
        </button>
      </div>
    </section>
  );
}
