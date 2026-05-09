import React from 'react';
import type { FlowDocumentSchema } from '../types';

interface FlowRoleCodeFieldProps {
  document?: FlowDocumentSchema | undefined;
  roleType: string;
  roleCode: unknown;
  powerExp: unknown;
  roleTypeOptions?: Array<{ value: string; label: string }> | undefined;
  disabled?: boolean | undefined;
  roleCodeRequired?: boolean | undefined;
  powerExpRequired?: boolean | undefined;
  roleCodeError?: string | undefined;
  powerExpError?: string | undefined;
  listRoleOptionsByType?: ((roleType: string) => Promise<Array<{ value: string; label: string }>>) | undefined;
  listSystemRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  onRoleCodeChange: (value: string) => void;
  onPowerExpChange: (value: string) => void;
}

type RoleFieldKind =
  | 'hidden'
  | 'work-role'
  | 'host-role'
  | 'system-role'
  | 'permission-expression'
  | 'plain';

interface BaseFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function includesKeyword(value: string, keyword: string): boolean {
  return value.replace(/\s+/g, '').includes(keyword.replace(/\s+/g, ''));
}

function getRoleTypeLabel(
  roleType: string,
  roleTypeOptions: Array<{ value: string; label: string }> | undefined,
): string {
  return roleTypeOptions?.find((option) => option.value === roleType)?.label?.trim() ?? '';
}

function resolveRoleFieldKind(roleType: string, roleTypeLabel: string): RoleFieldKind {
  if (roleType === 'NO') {
    return 'hidden';
  }
  if (roleType === 'EN' || includesKeyword(roleTypeLabel, '权限引擎')) {
    return 'permission-expression';
  }
  if (includesKeyword(roleTypeLabel, '办件角色')) {
    return 'work-role';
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
  return 'plain';
}

function buildRoleSelectOptions(
  options: Array<{ value: string; label: string }>,
  currentValue: unknown,
  emptyLabel: string,
): Array<{ value: string; label: string }> {
  const current = normalizeText(currentValue);
  const normalizedOptions = options.filter((option) => option.value);
  const merged = new Map<string, { value: string; label: string }>();

  merged.set('', { value: '', label: emptyLabel });
  for (const option of normalizedOptions) {
    merged.set(option.value, option);
  }
  if (current && !merged.has(current)) {
    merged.set(current, { value: current, label: current });
  }

  return Array.from(merged.values());
}

function Field({ label, value, disabled, placeholder, textarea, required, error, onChange }: BaseFieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const [draftValue, setDraftValue] = React.useState(stringValue);
  const isComposingRef = React.useRef(false);
  const lastCommittedValueRef = React.useRef(stringValue);

  React.useEffect(() => {
    if (stringValue !== lastCommittedValueRef.current && !isComposingRef.current) {
      setDraftValue(stringValue);
      lastCommittedValueRef.current = stringValue;
    }
  }, [stringValue]);

  React.useEffect(() => {
    if (disabled || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const controlClassName = `${textarea ? 'flow-config__textarea' : 'flow-config__input'}${error ? ' flow-config__control--invalid' : ''}`;

  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      {textarea ? (
        <textarea
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      ) : (
        <input
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      )}
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

function SelectField({
  label,
  value,
  disabled,
  options,
  error,
  required,
  onChange,
}: {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      <select
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        className={`flow-config__select${error ? ' flow-config__control--invalid' : ''}`}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

function WorkRoleSelectField({
  document,
  value,
  disabled,
  required,
  error,
  onChange,
}: {
  document?: FlowDocumentSchema | undefined;
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}) {
  const options = React.useMemo(() => {
    const workRoleOptions = (document?.roles ?? [])
      .map((role) => {
        const roleCode = normalizeText(role.roleCode);
        if (!roleCode) {
          return null;
        }
        const roleName = normalizeText(role.roleName);
        return {
          value: roleCode,
          label: roleName ? `${roleName} (${roleCode})` : roleCode,
        };
      })
      .filter((option): option is { value: string; label: string } => option !== null);

    return buildRoleSelectOptions(workRoleOptions, value, '请选择办件角色');
  }, [document?.roles, value]);

  return (
    <SelectField
      label="办件角色"
      value={value}
      disabled={disabled}
      options={options}
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}

function HostRoleSelectField({
  roleType,
  roleTypeLabel,
  value,
  disabled,
  required,
  error,
  listRoleOptionsByType,
  onChange,
}: {
  roleType: string;
  roleTypeLabel: string;
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  listRoleOptionsByType?: ((roleType: string) => Promise<Array<{ value: string; label: string }>>) | undefined;
  onChange: (value: string) => void;
}) {
  const [options, setOptions] = React.useState<Array<{ value: string; label: string }>>([]);

  React.useEffect(() => {
    let cancelled = false;
    if (!roleType || !listRoleOptionsByType) {
      setOptions([]);
      return undefined;
    }

    void listRoleOptionsByType(roleType)
      .then((nextOptions) => {
        if (!cancelled) {
          setOptions(nextOptions);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOptions([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listRoleOptionsByType, roleType]);

  const selectOptions = React.useMemo(
    () => buildRoleSelectOptions(options, value, `请选择${roleTypeLabel || '角色'}`),
    [options, roleTypeLabel, value],
  );

  return (
    <SelectField
      label={roleTypeLabel || '角色代码'}
      value={value}
      disabled={disabled}
      options={selectOptions}
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}

function SystemRoleSelectField({
  value,
  disabled,
  required,
  error,
  listSystemRoleOptions,
  onChange,
}: {
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  listSystemRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  onChange: (value: string) => void;
}) {
  const [options, setOptions] = React.useState<Array<{ value: string; label: string }>>([]);

  React.useEffect(() => {
    let cancelled = false;
    if (!listSystemRoleOptions) {
      setOptions([]);
      return undefined;
    }

    void listSystemRoleOptions()
      .then((nextOptions) => {
        if (!cancelled) {
          setOptions(nextOptions);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOptions([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listSystemRoleOptions]);

  const selectOptions = React.useMemo(
    () => buildRoleSelectOptions(options, value, '请选择系统角色'),
    [options, value],
  );

  return (
    <SelectField
      label="系统角色"
      value={value}
      disabled={disabled}
      options={selectOptions}
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}

function PermissionExpressionField({
  value,
  disabled,
  required,
  error,
  onChange,
}: {
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label="权限表达式"
      value={value}
      disabled={disabled}
      textarea
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}

export function FlowRoleCodeField({
  document,
  roleType,
  roleCode,
  powerExp,
  roleTypeOptions,
  disabled,
  roleCodeRequired,
  powerExpRequired,
  roleCodeError,
  powerExpError,
  listRoleOptionsByType,
  listSystemRoleOptions,
  onRoleCodeChange,
  onPowerExpChange,
}: FlowRoleCodeFieldProps) {
  const roleTypeLabel = React.useMemo(
    () => getRoleTypeLabel(roleType, roleTypeOptions),
    [roleType, roleTypeOptions],
  );
  const roleFieldKind = React.useMemo(
    () => resolveRoleFieldKind(roleType, roleTypeLabel),
    [roleType, roleTypeLabel],
  );

  if (roleFieldKind === 'hidden') {
    return null;
  }

  if (roleFieldKind === 'work-role') {
    return (
      <WorkRoleSelectField
        document={document}
        value={roleCode}
        disabled={disabled}
        required={roleCodeRequired}
        error={roleCodeError}
        onChange={onRoleCodeChange}
      />
    );
  }

  if (roleFieldKind === 'host-role') {
    return (
      <HostRoleSelectField
        roleType={roleType}
        roleTypeLabel={roleTypeLabel}
        value={roleCode}
        disabled={disabled}
        required={roleCodeRequired}
        error={roleCodeError}
        listRoleOptionsByType={listRoleOptionsByType}
        onChange={onRoleCodeChange}
      />
    );
  }

  if (roleFieldKind === 'system-role') {
    return (
      <SystemRoleSelectField
        value={roleCode}
        disabled={disabled}
        required={roleCodeRequired}
        error={roleCodeError}
        listSystemRoleOptions={listSystemRoleOptions}
        onChange={onRoleCodeChange}
      />
    );
  }

  if (roleFieldKind === 'permission-expression') {
    return (
      <PermissionExpressionField
        value={powerExp}
        disabled={disabled}
        required={powerExpRequired}
        error={powerExpError}
        onChange={onPowerExpChange}
      />
    );
  }

  return (
    <Field
      label="角色代码"
      value={roleCode}
      disabled={disabled}
      required={roleCodeRequired}
      error={roleCodeError}
      onChange={onRoleCodeChange}
    />
  );
}
