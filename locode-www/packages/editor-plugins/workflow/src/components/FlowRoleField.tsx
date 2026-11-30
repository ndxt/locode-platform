import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { FormulaDialog, type FormulaExpressionValue } from '@shenbi/formula-tools';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import type { FlowDocumentSchema, FlowRole } from '../types';
import { SelectField } from './FlowFields';
import { FlowBusinessOptionsContext } from './flow-business-options-context';
import type {
  FlowRoleFieldProps,
  FlowRoleOption,
  FlowRoleOptionsContextValue,
  FlowRoleOptionsProviderProps,
  RoleCodeFieldKind,
} from '../types';

const EMPTY_ROLE_OPTIONS_CONTEXT: FlowRoleOptionsContextValue = {
  roleTypeOptions: [],
  listFlowRoleOptions: async () => [],
  listRoleOptionsByType: async () => [],
  listSystemRoleOptions: async () => [],
};

const FlowRoleOptionsContext = React.createContext<FlowRoleOptionsContextValue>(
  EMPTY_ROLE_OPTIONS_CONTEXT,
);

function buildRecordOptions(result: Record<string, string>): FlowRoleOption[] {
  return Object.entries(result)
    .map(([value, label]) => ({
      value,
      label: label.trim() || value,
    }))
    .sort((left, right) => left.value.localeCompare(right.value));
}

function buildFlowRoleOptions(
  roles: FlowDocumentSchema['roles'],
  sortOptions = false,
): Array<{ value: string; label: string }> {
  const options = (Array.isArray(roles) ? roles : [])
    .map((role: FlowRole) => {
      const value = typeof role.roleCode === 'string' ? role.roleCode.trim() : '';
      if (!value) {
        return null;
      }
      const roleName = typeof role.roleName === 'string' ? role.roleName.trim() : '';
      return {
        value,
        label: roleName ? roleName + ' (' + value + ')' : value,
      };
    })
    .filter((option): option is { value: string; label: string } => option !== null);

  return sortOptions
    ? options.sort((left, right) => left.value.localeCompare(right.value))
    : options;
}

function buildRoleTypeOptions(options: FlowRoleOption[] | undefined, currentValue: unknown) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const merged = new Map<string, FlowRoleOption>([]);
  for (const option of normalizedOptions) {
    if (option.value !== 'NO') {
      merged.set(option.value, option);
    }
  }
  if (current && !merged.has(current)) {
    merged.set(current, { value: current, label: current });
  }
  return Array.from(merged.values());
}

function buildStrictRoleTypeOptions(options: FlowRoleOption[] | undefined) {
  return Array.isArray(options) ? options.filter((option) => option.value) : [];
}

function isPostDutyRoleTypeOption(option: FlowRoleOption): boolean {
  return option.label.replace(/\s+/g, '').includes('岗位职责');
}

function buildDynamicRoleTypeOptions(options: FlowRoleOption[]) {
  return options.filter(isPostDutyRoleTypeOption);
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

export function FlowRoleOptionsProvider({
  pluginContext,
  document,
  children,
}: FlowRoleOptionsProviderProps) {
  const locale = useCurrentLocale();
  const [roleTypeOptions, setRoleTypeOptions] = React.useState<FlowRoleOption[]>([]);
  const roleOptionsByTypeCacheRef = React.useRef<Map<string, FlowRoleOption[]>>(new Map());
  const roleOptionsByTypeInflightRef = React.useRef<Map<string, Promise<FlowRoleOption[]>>>(
    new Map(),
  );
  const flowRoleOptionsInflightRef = React.useRef<Promise<FlowRoleOption[]> | null>(null);
  const systemRoleOptionsCacheRef = React.useRef<FlowRoleOption[] | null>(null);
  const systemRoleOptionsInflightRef = React.useRef<Promise<FlowRoleOption[]> | null>(null);

  React.useEffect(() => {
    roleOptionsByTypeCacheRef.current.clear();
    roleOptionsByTypeInflightRef.current.clear();
    flowRoleOptionsInflightRef.current = null;
    systemRoleOptionsCacheRef.current = null;
    systemRoleOptionsInflightRef.current = null;
  }, [pluginContext]);

  React.useEffect(() => {
    let cancelled = false;
    if (!pluginContext?.commands?.execute) {
      setRoleTypeOptions([]);
      return undefined;
    }

    void executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoleTypes, undefined)
      .then((result) => {
        if (!cancelled) {
          setRoleTypeOptions(buildRecordOptions(result));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoleTypeOptions([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pluginContext]);

  const listFlowRoleOptions = React.useCallback(async (): Promise<FlowRoleOption[]> => {
    if (!pluginContext?.commands?.execute) {
      return [];
    }

    if (flowRoleOptionsInflightRef.current) {
      return await flowRoleOptionsInflightRef.current;
    }

    const request = executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listRoles,
      undefined,
    )
      .then((result) => buildFlowRoleOptions(result, true))
      .finally(() => {
        flowRoleOptionsInflightRef.current = null;
      });

    flowRoleOptionsInflightRef.current = request;
    return await request;
  }, [pluginContext]);

  const listRoleOptionsByType = React.useCallback(
    async (roleType: string): Promise<FlowRoleOption[]> => {
      const normalizedRoleType = roleType.trim();
      if (!normalizedRoleType || !pluginContext?.commands?.execute) {
        return [];
      }

      const cached = roleOptionsByTypeCacheRef.current.get(normalizedRoleType);
      if (cached) {
        return cached;
      }

      const inflight = roleOptionsByTypeInflightRef.current.get(normalizedRoleType);
      if (inflight) {
        return await inflight;
      }

      const request = executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRolesByType, {
        roleType: normalizedRoleType,
      })
        .then((result) => {
          const options = buildRecordOptions(result);
          roleOptionsByTypeCacheRef.current.set(normalizedRoleType, options);
          return options;
        })
        .finally(() => {
          roleOptionsByTypeInflightRef.current.delete(normalizedRoleType);
        });

      roleOptionsByTypeInflightRef.current.set(normalizedRoleType, request);
      return await request;
    },
    [pluginContext],
  );

  const listSystemRoleOptions = React.useCallback(async (): Promise<FlowRoleOption[]> => {
    if (!pluginContext?.commands?.execute) {
      return [];
    }

    if (systemRoleOptionsCacheRef.current) {
      return systemRoleOptionsCacheRef.current;
    }

    if (systemRoleOptionsInflightRef.current) {
      return await systemRoleOptionsInflightRef.current;
    }

    const request = executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listSystemRoles,
      undefined,
    )
      .then((result) => {
        const options = buildRecordOptions(result);
        systemRoleOptionsCacheRef.current = options;
        return options;
      })
      .finally(() => {
        systemRoleOptionsInflightRef.current = null;
      });

    systemRoleOptionsInflightRef.current = request;
    return await request;
  }, [pluginContext]);

  const contextValue = React.useMemo<FlowRoleOptionsContextValue>(
    () => ({
      document,
      roleTypeOptions,
      listFlowRoleOptions,
      listRoleOptionsByType,
      listSystemRoleOptions,
    }),
    [document, listFlowRoleOptions, listRoleOptionsByType, listSystemRoleOptions, roleTypeOptions],
  );

  return (
    <FlowRoleOptionsContext.Provider value={contextValue}>
      {children}
    </FlowRoleOptionsContext.Provider>
  );
}

interface PermissionExpressionFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

function PermissionExpressionField({
  label,
  value,
  disabled,
  required,
  error,
  onChange,
}: PermissionExpressionFieldProps) {
  const { pluginContext } = React.useContext(FlowBusinessOptionsContext);
  const locale = useCurrentLocale();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  const handleConfirm = React.useCallback(
    (formulaValue: FormulaExpressionValue) => {
      onChange(formulaValue.expression);
      setDialogOpen(false);
    },
    [onChange],
  );

  const handleCancel = React.useCallback(() => {
    setDialogOpen(false);
  }, []);

  const currentFormulaValue = React.useMemo<FormulaExpressionValue>(
    () => ({
      id: '',
      name: label,
      expression: stringValue,
      description: '',
    }),
    [label, stringValue],
  );

  return (
    <>
      <label className="flow-config__field">
        <span className="flow-config__field-label">
          {label}
          {required ? <span className="flow-config__field-required">*</span> : null}
        </span>
        <textarea
          value={stringValue}
          disabled={disabled}
          placeholder={workflowText(
            'flowRoleField.PermissionExpressionField.placeholder.clickToEditThePermissionExpression',
          )}
          className={`flow-config__textarea${error ? ' flow-config__control--invalid' : ''}`}
          aria-invalid={Boolean(error)}
          onClick={() => !disabled && setDialogOpen(true)}
        />
        {error ? <span className="flow-config__field-error">{error}</span> : null}
      </label>
      <FormulaDialog
        topUnit={pluginContext?.backend?.topUnit}
        open={dialogOpen}
        value={currentFormulaValue}
        referenceKinds={['user', 'organization', 'role', 'job']}
        onCancel={handleCancel}
        onConfirm={handleConfirm}
      />
    </>
  );
}

export function FlowRoleField({
  roleType,
  roleCode,
  powerExp,
  roleTypeMode = 'all',
  disabled,
  fieldError,
  onChange,
  onPowerExpChange,
}: FlowRoleFieldProps) {
  const locale = useCurrentLocale();
  const {
    document,
    roleTypeOptions,
    listFlowRoleOptions,
    listRoleOptionsByType,
    listSystemRoleOptions,
  } = React.useContext(FlowRoleOptionsContext);
  const [roleCodeOptions, setRoleCodeOptions] = React.useState<FlowRoleOption[]>([]);

  const dynamicRoleTypeOptions = React.useMemo(
    () => buildDynamicRoleTypeOptions(buildStrictRoleTypeOptions(roleTypeOptions)),
    [roleTypeOptions],
  );
  const dynamicRoleType = dynamicRoleTypeOptions[0]?.value ?? '';
  const effectiveRoleType = roleTypeMode === 'post-duty-only' ? dynamicRoleType : roleType;
  const lockRoleType = roleTypeMode === 'post-duty-only' && Boolean(dynamicRoleType);

  const resolvedRoleTypeOptions = React.useMemo(() => {
    if (roleTypeMode === 'post-duty-only') {
      return dynamicRoleTypeOptions;
    }
    return buildRoleTypeOptions(roleTypeOptions, roleType);
  }, [dynamicRoleTypeOptions, roleType, roleTypeMode, roleTypeOptions]);

  React.useEffect(() => {
    if (roleTypeMode !== 'post-duty-only' || !dynamicRoleType || roleType === dynamicRoleType) {
      return;
    }
    onChange(dynamicRoleType, '');
  }, [dynamicRoleType, onChange, roleType, roleTypeMode]);

  const roleTypeLabel = React.useMemo(() => {
    return (
      resolvedRoleTypeOptions.find((option) => option.value === effectiveRoleType)?.label?.trim() ??
      ''
    );
  }, [effectiveRoleType, resolvedRoleTypeOptions]);

  const roleCodeFieldKind = React.useMemo(
    () => resolveRoleCodeFieldKind(effectiveRoleType, roleTypeLabel),
    [effectiveRoleType, roleTypeLabel],
  );

  React.useEffect(() => {
    if (roleCodeFieldKind === 'hidden' || roleCodeFieldKind === 'permission-expression') {
      setRoleCodeOptions([]);
      return;
    }

    if (roleCodeFieldKind === 'flow-role') {
      const documentRoleOptions = buildFlowRoleOptions(document?.roles);
      if (documentRoleOptions.length > 0) {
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

    let cancelled = false;
    listRoleOptionsByType(effectiveRoleType)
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
    effectiveRoleType,
    roleCodeFieldKind,
    listFlowRoleOptions,
    listRoleOptionsByType,
    listSystemRoleOptions,
    document?.roles,
  ]);

  const roleCodeLabel = React.useMemo(() => {
    if (roleCodeFieldKind === 'flow-role') {
      return workflowText('flowRoleField.roleCodeLabel.workTeamRole');
    }
    if (roleCodeFieldKind === 'system-role') {
      return workflowText('flowRoleField.roleCodeLabel.systemRole');
    }
    return roleTypeLabel;
  }, [roleCodeFieldKind, roleTypeLabel, locale]);

  const handleRoleTypeChange = React.useCallback(
    (value: string) => {
      onChange(value, '');
    },
    [onChange],
  );

  const handleRoleCodeChange = React.useCallback(
    (value: string) => {
      onChange(effectiveRoleType, value);
    },
    [effectiveRoleType, onChange],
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
        label={workflowText('flowRoleField.FlowRoleField.label.roleType')}
        value={effectiveRoleType}
        disabled={disabled || lockRoleType}
        options={resolvedRoleTypeOptions}
        required
        showRequiredEmptyOption={!lockRoleType}
        error={fieldError('roleType')}
        onChange={handleRoleTypeChange}
      />
      {roleCodeFieldKind !== 'hidden' ? (
        roleCodeFieldKind === 'permission-expression' ? (
          <PermissionExpressionField
            label={workflowText('flowRoleField.FlowRoleField.label.permissionExpression')}
            value={powerExp}
            disabled={disabled || !effectiveRoleType}
            required
            error={fieldError('powerExp')}
            onChange={handlePowerExpChange}
          />
        ) : (
          <SelectField
            label={roleCodeLabel}
            value={roleCode}
            disabled={disabled || !effectiveRoleType}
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
