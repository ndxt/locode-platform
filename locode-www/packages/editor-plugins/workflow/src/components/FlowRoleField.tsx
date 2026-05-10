import React from 'react';
import type { FlowDocumentSchema, FlowRole } from '../types';
import { SelectField } from './FlowFields';

export interface FlowRoleFieldProps {
  roleType: string;
  roleCode: string;
  roleTypeOptions: Array<{ value: string; label: string }> | undefined;
  document?: FlowDocumentSchema | undefined;
  listFlowRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  listRoleOptionsByType?:
    | ((roleType: string) => Promise<Array<{ value: string; label: string }>>)
    | undefined;
  listSystemRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  disabled?: boolean | undefined;
  fieldError: (fieldName: string) => string | undefined;
  onChange: (roleType: string, roleCode: string) => void;
}

function buildFlowRoleOptions(
  roles: FlowDocumentSchema['roles'],
): Array<{ value: string; label: string }> {
  return (Array.isArray(roles) ? roles : [])
    .map((role: FlowRole) => {
      const value = typeof role.roleCode === 'string' ? role.roleCode.trim() : '';
      if (!value) {
        return null;
      }
      const roleName = typeof role.roleName === 'string' ? role.roleName.trim() : '';
      return {
        value,
        label: roleName ? `${roleName} (${value})` : value,
      };
    })
    .filter((option): option is { value: string; label: string } => option !== null);
}

function includesKeyword(value: string, keyword: string): boolean {
  return value.replace(/\s+/g, '').includes(keyword.replace(/\s+/g, ''));
}

export function FlowRoleField({
  roleType,
  roleCode,
  roleTypeOptions,
  document,
  listFlowRoleOptions,
  listRoleOptionsByType,
  disabled,
  fieldError,
  onChange,
}: FlowRoleFieldProps) {
  const [roleCodeOptions, setRoleCodeOptions] = React.useState<
    Array<{ value: string; label: string }>
  >([]);

  const resolvedRoleTypeOptions = React.useMemo(() => {
    const normalizedOptions = Array.isArray(roleTypeOptions)
      ? roleTypeOptions.filter((option) => option.value)
      : [];
    const current = typeof roleType === 'string' ? roleType.trim() : '';
    const merged = new Map(normalizedOptions.map((option) => [option.value, option]));
    if (current && !merged.has(current)) {
      merged.set(current, { value: current, label: current });
    }
    return Array.from(merged.values());
  }, [roleTypeOptions, roleType]);

  const roleTypeLabel = React.useMemo(() => {
    return resolvedRoleTypeOptions.find((option) => option.value === roleType)?.label?.trim() ?? '';
  }, [roleType, resolvedRoleTypeOptions]);

  const isFlowRoleType = roleType === 'BJ' || includesKeyword(roleTypeLabel, '办件角色');

  React.useEffect(() => {
    if (!roleType) {
      setRoleCodeOptions([]);
      return;
    }

    if (isFlowRoleType) {
      const documentRoleOptions = buildFlowRoleOptions(document?.roles);
      if (documentRoleOptions.length > 0 || !listFlowRoleOptions) {
        setRoleCodeOptions(documentRoleOptions);
        return;
      }

      let cancelled = false;
      listFlowRoleOptions()
        .then((options) => {
          if (!cancelled) {
            setRoleCodeOptions(options);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRoleCodeOptions([]);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (!listRoleOptionsByType) {
      setRoleCodeOptions([]);
      return;
    }

    let cancelled = false;
    listRoleOptionsByType(roleType)
      .then((options) => {
        if (!cancelled) {
          setRoleCodeOptions(options);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoleCodeOptions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [roleType, isFlowRoleType, listFlowRoleOptions, listRoleOptionsByType, document?.roles]);

  const roleCodeLabel = React.useMemo(() => {
    if (!roleType) {
      return '角色代码';
    }
    return roleTypeLabel || '角色代码';
  }, [roleType, roleTypeLabel]);

  const handleRoleTypeChange = React.useCallback(
    (value: string) => {
      onChange(value, '');
    },
    [onChange],
  );

  const handleRoleCodeChange = React.useCallback(
    (value: string) => {
      onChange(roleType, value);
    },
    [onChange, roleType],
  );

  return (
    <>
      <SelectField
        label="角色类别"
        value={roleType}
        disabled={disabled}
        options={resolvedRoleTypeOptions}
        required
        error={fieldError('roleType')}
        onChange={handleRoleTypeChange}
      />
      <SelectField
        label={roleCodeLabel}
        value={roleCode}
        disabled={disabled || !roleType}
        options={roleCodeOptions}
        required
        error={fieldError('roleCode')}
        onChange={handleRoleCodeChange}
      />
    </>
  );
}
