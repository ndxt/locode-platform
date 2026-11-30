import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Button, Input, InputNumber, Select, Space } from 'antd';
import {
  compileAgentForm,
  resolveAgentFormFields,
  validateAgentFormValues,
  type AgentParameterOptions,
  type AgentFormField,
  type AgentFormObject,
  type AgentFormValue,
} from '@shenbi/schema';
import { FileUpload } from '../FileUpload';

export interface AgentActionFormProps {
  /** The host must reload the authorized API or published page contract before acting. */
  inputSchema: unknown;
  purpose?: 'api' | 'page';
  parameterOptions?: AgentParameterOptions | undefined;
  values: AgentFormObject;
  disabled?: boolean;
  onChange: (values: AgentFormObject) => void;
  onOpenBusinessPage?: () => void;
}

const issueLabels: Record<string, string> = {
  get required() {
    return applicationsText('completeThisField');
  },
  get 'null-not-allowed'() {
    return applicationsText('aNullValueIsNotAllowed');
  },
  get enum() {
    return applicationsText('selectAnAllowedValue');
  },
  get object() {
    return applicationsText('completeTheObjectFields');
  },
  get 'unknown-field'() {
    return applicationsText('someFieldsAreNotDeclaredInThe');
  },
  get array() {
    return applicationsText('completeTheDetailList');
  },
  get 'array-duplicates'() {
    return applicationsText('theSameItemCannotBeSelectedTwice');
  },
  get 'array-length'() {
    return applicationsText('theNumberOfDetailRowsExceedsThe');
  },
  get string() {
    return applicationsText('enterText');
  },
  get 'string-length'() {
    return applicationsText('textLengthDoesNotMeetTheRequirements');
  },
  get 'non-blank'() {
    return applicationsText('theValueCannotConsistOnlyOfWhitespace');
  },
  get date() {
    return applicationsText('enterAValidDate');
  },
  get 'date-time'() {
    return applicationsText('enterAValidDateAndTimeWith');
  },
  get 'file-id'() {
    return applicationsText('uploadABusinessAttachment');
  },
  get boolean() {
    return applicationsText('selectYesOrNo');
  },
  get number() {
    return applicationsText('enterAValidNumber');
  },
  get 'number-range'() {
    return applicationsText('theNumberIsOutsideTheAllowedRange');
  },
  get 'multiple-of'() {
    return applicationsText('theNumberDoesNotMeetThePrecision');
  },
  get 'value-too-complex'() {
    return applicationsText('tooMuchFormDataUseTheBusiness');
  },
};

/** An enum description may list its first option after a short caption; that option
 * belongs in the help text, rather than becoming part of the field's label.
 */
function enumCaptionSchema(inputSchema: unknown): unknown {
  if (!inputSchema || typeof inputSchema !== 'object' || Array.isArray(inputSchema))
    return inputSchema;
  const schema = inputSchema as Record<string, unknown>;
  const result = { ...schema };
  if (
    Array.isArray(schema.enum) &&
    schema.title === undefined &&
    typeof schema.description === 'string'
  ) {
    const caption = schema.description.match(/^\s*([^:：\n=；;，,。]{1,30})\s*[:：]/u)?.[1]?.trim();
    if (caption) result.title = caption;
  }
  if (
    schema.properties &&
    typeof schema.properties === 'object' &&
    !Array.isArray(schema.properties)
  )
    result.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([name, child]) => [name, enumCaptionSchema(child)]),
    );
  if (schema.items) result.items = enumCaptionSchema(schema.items);
  return result;
}

/** Trusted controls only. File upload uses the existing platform component; no business execution here.
 * The form consumes projected API/page parameter schema, never arbitrary model-generated PageSchema/JSX/actions.
 */
export function AgentActionForm({
  inputSchema,
  purpose = 'api',
  parameterOptions,
  values,
  disabled = false,
  onChange,
  onOpenBusinessPage,
}: AgentActionFormProps) {
  useCurrentLocale();
  const compiled = useMemo(() => {
    const original = compileAgentForm(inputSchema);
    // Only project labels after the original contract passes the bounded schema compiler.
    return original.supported ? compileAgentForm(enumCaptionSchema(inputSchema)) : original;
  }, [inputSchema]);
  // Keep a field visible while typing; do not make a completed input disappear mid-edit.
  const [initialIssues] = useState(() =>
    compiled.supported ? validateAgentFormValues(compiled.form, values, 'submit') : [],
  );
  const [editing, setEditing] = useState<string[]>([]);
  const [optional, setOptional] = useState(false);
  if (!compiled.supported)
    return (
      <Space orientation="vertical">
        <Alert type="info" title={applicationsText('thisInputIsTooComplexContinueOn')} />
        {onOpenBusinessPage && (
          <Button onClick={onOpenBusinessPage}>{applicationsText('openBusinessPage')}</Button>
        )}
      </Space>
    );
  const { form } = compiled;
  const fields = resolveAgentFormFields(form.fields, form.condition, values);
  const issues = validateAgentFormValues(form, values, 'submit');
  const change = (path: Array<string | number>, value: AgentFormValue | undefined) => {
    if (disabled) return;
    // Field paths come only from the compiled schema and controlled array indexes.
    const copy = structuredClone(values);
    let target: Record<string | number, unknown> = copy;
    for (let index = 0; index < path.length - 1; index++) {
      const key = path[index]!;
      if (!target[key] || typeof target[key] !== 'object')
        target[key] = typeof path[index + 1] === 'number' ? [] : {};
      target = target[key] as Record<string | number, unknown>;
    }
    const key = path[path.length - 1]!;
    if (value === undefined) delete target[key];
    else target[key] = value;
    onChange(copy);
  };
  const renderField = (
    field: AgentFormField,
    value: AgentFormValue | undefined,
    path: Array<string | number>,
  ): ReactNode => {
    const key = JSON.stringify(path);
    const label = `${field.label}${field.required ? ' *' : ''}`;
    const fieldErrors = issues.filter((i) => JSON.stringify(i.path) === key);
    const props = {
      disabled,
      'aria-label': path.map(String).join('.'),
      'aria-invalid': fieldErrors.length > 0,
    };
    let control: ReactNode;
    if (field.kind === 'object') {
      const data = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      control = (
        <fieldset disabled={disabled}>
          {resolveAgentFormFields(field.fields!, field.condition, data).map((f) =>
            renderField(f, data[f.name], [...path, f.name]),
          )}
        </fieldset>
      );
    } else if (field.format === 'locode-file-id') {
      control = (
        <FileUpload
          disabled={disabled}
          value={typeof value === 'string' ? value : undefined}
          maxCount={1}
          multiple={false}
          buttonText={applicationsText('uploadField', { value0: field.label })}
          onChange={(fileId) =>
            change(path, typeof fileId === 'string' && fileId ? fileId : undefined)
          }
        />
      );
    } else if (field.kind === 'array' && field.item?.choices && field.uniqueItems) {
      const choices = field.item.choices;
      const selected = Array.isArray(value) ? value : [];
      control = (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Select
            {...props}
            mode="multiple"
            style={{ minWidth: 260, width: '100%' }}
            allowClear
            value={selected
              .map((value) => choices.findIndex((choice) => choice === value))
              .filter((i) => i >= 0)}
            options={choices.map((value, i) => ({
              value: i,
              label:
                parameterOptions?.[path.join('.')]?.find((option) => option.value === value)
                  ?.label ?? String(value),
              disabled: selected.length >= field.maxItems! && !selected.includes(value),
            }))}
            onChange={(indices: number[]) =>
              change(
                path,
                indices.map((i) => choices[i]!),
              )
            }
          />
          <span>
            {applicationsText('selectionCount', { selected: selected.length, max: field.maxItems })}
          </span>
        </Space>
      );
    } else if (field.kind === 'array') {
      const rows = Array.isArray(value) ? value : [];
      control = (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {rows.slice(0, field.maxItems).map((row, i) => (
            <div key={i}>
              {renderField({ ...field.item!, label: `${field.label} ${i + 1}` }, row, [...path, i])}
              <Button
                disabled={disabled}
                onClick={() =>
                  change(
                    path,
                    rows.filter((_, index) => index !== i),
                  )
                }
              >
                {applicationsText('deleteDetailRow', { index: i + 1 })}
              </Button>
            </div>
          ))}
          <Button
            disabled={disabled || rows.length >= field.maxItems!}
            onClick={() =>
              change(path, [
                ...rows,
                field.item!.kind === 'object'
                  ? {}
                  : field.item!.kind === 'boolean'
                    ? false
                    : field.item!.kind === 'string'
                      ? ''
                      : null,
              ])
            }
          >
            {applicationsText('addDetail', { label: field.label })}
          </Button>
          <span>{applicationsText('formRowLimit', { max: field.maxItems })}</span>
        </Space>
      );
    } else if (field.choices) {
      // Index-valued options preserve null/boolean/number identity without coercion.
      const selected = field.choices.findIndex((v) => v === value);
      control = (
        <Select
          {...props}
          style={{ minWidth: 180 }}
          allowClear
          value={selected < 0 ? undefined : selected}
          options={field.choices.map((v, i) => ({
            value: i,
            label:
              parameterOptions?.[path.join('.')]?.find((option) => option.value === v)?.label ??
              (v === null ? applicationsText('null') : String(v)),
          }))}
          onChange={(i: number | undefined) =>
            change(path, i === undefined ? undefined : field.choices![i])
          }
        />
      );
    } else if (field.kind === 'boolean') {
      control = (
        <Select
          {...props}
          style={{ minWidth: 180 }}
          placeholder={applicationsText('select')}
          value={typeof value === 'boolean' ? String(value) : undefined}
          options={[
            { value: 'true', label: applicationsText('yes') },
            { value: 'false', label: applicationsText('no') },
          ]}
          onChange={(selected) => change(path, selected === 'true')}
        />
      );
    } else if (field.kind === 'integer' || field.kind === 'number') {
      control = (
        <InputNumber
          {...props}
          value={typeof value === 'number' ? value : null}
          step={field.multipleOf ?? 1}
          onChange={(v) => change(path, typeof v === 'number' ? v : undefined)}
        />
      );
    } else if (field.format === 'date-time') {
      const offset =
        typeof value === 'string' ? value.match(/(?:Z|[+-]\d{2}:\d{2})$/)?.[0] : undefined;
      // Keep the wall time as text: interpreting an existing offset timestamp in the
      // browser timezone can change its day or normalize a foreign time across a DST gap.
      control = (
        <Input
          {...props}
          type="datetime-local"
          step={1}
          value={typeof value === 'string' ? (offset ? value.slice(0, -offset.length) : value) : ''}
          onChange={(event) => {
            const wallTime = event.target.value;
            if (!wallTime) return change(path, undefined);
            // Native controls can omit zero seconds, while the API requires them.
            const timestamp = wallTime.length === 16 ? `${wallTime}:00` : wallTime;
            let timezone = offset;
            if (!timezone) {
              // First selection uses the offset for that local date, including its DST rule.
              const minutes = -new Date(timestamp).getTimezoneOffset();
              const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0');
              const remainder = String(Math.abs(minutes) % 60).padStart(2, '0');
              timezone = `${minutes >= 0 ? '+' : '-'}${hours}:${remainder}`;
            }
            change(path, timestamp + timezone);
          }}
        />
      );
    } else {
      control = (
        <Input
          {...props}
          type={field.format === 'date' ? 'date' : 'text'}
          inputMode={field.digitCount !== undefined ? 'numeric' : undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => change(path, e.target.value)}
        />
      );
    }
    return (
      <div key={key} style={{ marginBottom: 12 }}>
        <div>{label}</div>
        {control}
        {field.description && (
          <div style={{ color: 'var(--ant-color-text-secondary)' }}>{field.description}</div>
        )}
        {fieldErrors.map((e, i) => (
          <div key={i} role="alert">
            {e.code === 'fixed-digits' && field.digitCount !== undefined
              ? applicationsText('enterExactlyAsciiDigits', { count: field.digitCount })
              : (issueLabels[e.code] ?? applicationsText('theInputDoesNotMeetTheRequirements'))}
          </div>
        ))}
        {!field.required && value !== undefined && (
          <Button size="small" disabled={disabled} onClick={() => change(path, undefined)}>
            {applicationsText('clearThisField')}
          </Button>
        )}
        {field.nullable && value !== null && (
          <Button size="small" disabled={disabled} onClick={() => change(path, null)}>
            {applicationsText('setToNull')}
          </Button>
        )}
        {value === null && <span>{applicationsText('currentValueNull')}</span>}
      </div>
    );
  };
  const needsInput = (field: AgentFormField) =>
    initialIssues.some((issue) => issue.path[0] === field.name) ||
    editing.includes(field.name) ||
    issues.some((issue) => issue.path[0] === field.name);
  const known = fields.filter((field) => values[field.name] !== undefined && !needsInput(field));
  const summary = (field: AgentFormField, value: AgentFormValue | undefined): ReactNode => {
    if (field.format === 'locode-file-id' && typeof value === 'string')
      return <FileUpload value={value} disabled maxCount={1} />;
    if (field.format === 'date-time' && typeof value === 'string')
      return value.replace('T', ' ').replace(/(Z|[+-]\d{2}:\d{2})$/, ' $1');
    if (field.kind === 'array' && Array.isArray(value))
      return (
        <div>
          <span>{applicationsText('totalItems', { count: value.length })}</span>
          <ol style={{ paddingInlineStart: 20 }}>
            {value.map((row, i) => (
              <li key={i}>
                {parameterOptions?.[field.name]?.find((option) => option.value === row)?.label ??
                  summary(field.item!, row)}
              </li>
            ))}
          </ol>
        </div>
      );
    if (field.kind === 'object' && value && typeof value === 'object' && !Array.isArray(value))
      return (
        <dl>
          {field
            .fields!.filter((child) => value[child.name] !== undefined)
            .map((child) => (
              <div key={child.name}>
                <dt>{child.label}</dt>
                <dd>{summary(child, value[child.name])}</dd>
              </div>
            ))}
        </dl>
      );
    return value === null
      ? applicationsText('null')
      : typeof value === 'boolean'
        ? value
          ? applicationsText('yes')
          : applicationsText('no')
        : String(value ?? '');
  };
  const missing = fields.filter(needsInput);
  const extra = fields.filter((field) => !needsInput(field) && values[field.name] === undefined);
  return (
    <section
      aria-label={
        purpose === 'page' ? applicationsText('pageParameters') : applicationsText('aPIParameters')
      }
    >
      {known.length > 0 && (
        <dl aria-label={applicationsText('knownInformation')}>
          {known.map((field) => (
            <div key={field.name}>
              <dt>{field.label}</dt>
              <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {parameterOptions?.[field.name]?.find(
                  (option) => option.value === values[field.name],
                )?.label ?? summary(field, values[field.name])}
                {!disabled && (
                  <Button
                    size="small"
                    onClick={() => setEditing((current) => [...current, field.name])}
                  >
                    {applicationsText('edit')}
                    {field.label}
                  </Button>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {missing.map((field) => renderField(field, values[field.name], [field.name]))}
      {!missing.length && !disabled && (
        <span>
          {purpose === 'page'
            ? applicationsText('allRequiredInformationIsReadyYouCan')
            : applicationsText('allRequiredInformationIsReadyYouCan2')}
        </span>
      )}
      {extra.length > 0 && !disabled && (
        <>
          <Button onClick={() => setOptional((value) => !value)}>
            {optional
              ? applicationsText('hideOptionalInformation')
              : applicationsText('addOptionalInformation')}
          </Button>
          {optional && extra.map((field) => renderField(field, values[field.name], [field.name]))}
        </>
      )}
      {issues
        .filter((issue) => issue.code === 'unknown-field' || issue.path.length === 0)
        .map((issue, i) => (
          <div key={i} role="alert">
            {issueLabels[issue.code] ?? applicationsText('theInputDoesNotMeetTheRequirements')}
          </div>
        ))}
    </section>
  );
}
