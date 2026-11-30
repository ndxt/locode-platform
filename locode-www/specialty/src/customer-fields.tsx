import { useState } from 'react';
import { SelectField } from './select-field';
import { customerFacets, type CustomerContext, type CustomerFacet } from './types';

type Selection = Partial<Record<keyof CustomerContext, string>>;

export function customerContextFrom(data: FormData): CustomerContext | undefined {
  const organizationType = data.get('customerType') as CustomerContext['organizationType'] | '';
  if (!organizationType) return undefined;
  const context: CustomerContext = { organizationType };
  if (organizationType === 'enterprise') {
    const ownership = data.get('customerOwnership') as CustomerContext['ownership'] | '';
    const size = data.get('customerSize') as CustomerContext['size'] | '';
    if (ownership) context.ownership = ownership;
    if (size) context.size = size;
  }
  return context;
}

export function CustomerFields({
  initial,
  search = false,
  onChange,
}: {
  initial?: Selection | undefined;
  search?: boolean;
  onChange?: () => void;
}) {
  const [selected, setSelected] = useState<Selection>(() => ({ ...initial }));
  const organization = selected.organizationType || '';
  const includeEnterpriseFields = (type: string) => type === 'enterprise' || (search && !type);
  return (
    <fieldset className="customer-fields">
      <legend>客户类型</legend>
      <div className="filter-grid">
        {(Object.keys(customerFacets) as CustomerFacet[]).map((key) => {
          const { field, label, values } = customerFacets[key];
          if (key !== 'customerType' && !includeEnterpriseFields(organization)) return null;
          const updateField = (value: string) => {
            onChange?.();
            setSelected((previous) =>
              key === 'customerType' && !includeEnterpriseFields(value)
                ? { organizationType: value }
                : { ...previous, [field]: value },
            );
          };
          const options = Object.entries(values).map(([value, label]) => ({ value, label }));
          const empty = key === 'customerType' ? '未分类' : '未填写';
          return (
            <SelectField
              key={key}
              name={key}
              label={label}
              size={search ? 'small' : 'middle'}
              placeholder={search ? `选择${label}` : empty}
              options={search ? options : [{ value: '', label: empty }, ...options]}
              value={selected[field] || ''}
              onChange={updateField}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
