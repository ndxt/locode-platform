import React from 'react';
import type { FlowDocumentSchema, FlowRole } from '../types';
import { Field, SelectField } from './FlowFields';

export interface FlowRoleFieldProps {
  roleType: string;
  roleCode: string;
  powerExp: string;
  roleTypeOptions: Array<{ value: string; label: string }> | undefined;
  lockRoleType?: boolean | undefined;
  document?: FlowDocumentSchema | undefined;
  listFlowRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  listRoleOptionsByType?:
    | ((roleType: string) => Promise<Array<{ value: string; label: string }>>)
    | undefined;
  listSystemRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  disabled?: boolean | undefined;
  fieldError: (fieldName: string) => string | undefined;
  onChange: (roleType: string, roleCode: string) => void;
  onPowerExpChange: (powerExp: string) => void;
}

type RoleCodeFieldKind =
  | 'hidden'
  | 'flow-role'
  | 'host-role'
  | 'system-role'
  | 'permission-expression';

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

function resolveRoleCodeFieldKind(roleType: string, roleTypeLabel: string): RoleCodeFieldKind {
  if (!roleType || roleType === 'NO') {
    return 'hidden';
  }
  if (roleType === 'EN' || includesKeyword(roleTypeLabel, '权限引擎')) {
    return 'permission-expression';
  }
  if (roleType === 'BJ' || includesKeyword(roleTypeLabel, '办件角色')) {
    return 'flow-role';
  }
  if (includesKeyword(roleTypeLabel, '系统角色')) {
    return 'system-role';
  }
  if (
    ['岗位职责', '行政职位', '已定义表达式'].some((keyword) =>
      includesKeyword(roleTypeLabel, keyword),
    )
  ) {
    return 'host-role';
  }
  return 'hidden';
}

export function FlowRoleField({
  roleType,
  roleCode,
  powerExp,
  roleTypeOptions,
  lockRoleType,
  document,
  listFlowRoleOptions,
  listRoleOptionsByType,
  listSystemRoleOptions,
  disabled,
  fieldError,
  onChange,
  onPowerExpChange,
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

  const roleCodeFieldKind = React.useMemo(
    () => resolveRoleCodeFieldKind(roleType, roleTypeLabel),
    [roleType, roleTypeLabel],
  );

  React.useEffect(() => {
    if (roleCodeFieldKind === 'hidden' || roleCodeFieldKind === 'permission-expression') {
      setRoleCodeOptions([]);
      return;
    }

    if (roleCodeFieldKind === 'flow-role') {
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

    if (roleCodeFieldKind === 'system-role') {
      if (!listSystemRoleOptions) {
        setRoleCodeOptions([]);
        return;
      }

      let cancelled = false;
      listSystemRoleOptions()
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
  }, [
    roleType,
    roleCodeFieldKind,
    listFlowRoleOptions,
    listRoleOptionsByType,
    listSystemRoleOptions,
    document?.roles,
  ]);

  const roleCodeLabel = React.useMemo(() => {
    if (roleCodeFieldKind === 'flow-role') {
      return '办件角色';
    }
    if (roleCodeFieldKind === 'system-role') {
      return '系统角色';
    }
    return roleTypeLabel;
  }, [roleCodeFieldKind, roleTypeLabel]);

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

  const handlePowerExpChange = React.useCallback(
    (value: string) => {
      onPowerExpChange(value);
    },
    [onPowerExpChange],
  );

  return (
    <>
      <SelectField
        label="角色类别"
        value={roleType}
        disabled={disabled || lockRoleType}
        options={resolvedRoleTypeOptions}
        required
        showRequiredEmptyOption={!lockRoleType}
        error={fieldError('roleType')}
        onChange={handleRoleTypeChange}
      />
      {roleCodeFieldKind !== 'hidden' ? (
        roleCodeFieldKind === 'permission-expression' ? (
          <Field
            label="权限表达式"
            value={powerExp}
            disabled={disabled || !roleType}
            textarea
            required
            error={fieldError('powerExp')}
            onChange={handlePowerExpChange}
          />
        ) : (
          <SelectField
            label={roleCodeLabel}
            value={roleCode}
            disabled={disabled || !roleType}
            options={roleCodeOptions}
            required
            error={fieldError('roleCode')}
            onChange={handleRoleCodeChange}
          />
        )
      ) : null}
    </>
  );
}
