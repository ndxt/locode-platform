import { erText, useErLocale, erMessage, useErMessageState, ErDisplayError } from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Input, Modal, Select, Switch, Typography } from 'antd';
import {
  normalizeMetadataColumnBehavior,
  type MetadataColumnAutoCreateCondition,
  type MetadataColumnAutoCreateRule,
  type MetadataColumnBehaviorPersistenceFields,
  type MetadataColumnReferenceType,
} from '@shenbi/schema';
import type { ColumnDef } from '../types';

export interface MetadataColumnConfigDialogProps {
  open: boolean;
  column: ColumnDef | null;
  onCancel: () => void;
  onSave: (
    column: ColumnDef,
    values: MetadataColumnBehaviorPersistenceFields,
  ) => void | Promise<void>;
}

const AUTO_CREATE_OPTIONS: Array<{ value: MetadataColumnAutoCreateRule; label: string }> = [
  {
    value: 'N',
    get label() {
      return erText('ui.none');
    },
  },
  {
    value: 'C',
    get label() {
      return erText('ui.constant');
    },
  },
  {
    value: 'F',
    get label() {
      return erText('ui.expression');
    },
  },
  {
    value: 'U',
    get label() {
      return erText('ui.uuid');
    },
  },
  {
    value: 'S',
    get label() {
      return erText('ui.sequence');
    },
  },
  {
    value: 'A',
    get label() {
      return erText('ui.autoIncrementID');
    },
  },
  {
    value: 'O',
    get label() {
      return erText('ui.childTableSequence');
    },
  },
  {
    value: 'W',
    get label() {
      return erText('ui.snowflakeAlgorithm');
    },
  },
];

const AUTO_CREATE_CONDITION_OPTIONS: Array<{
  value: MetadataColumnAutoCreateCondition;
  label: string;
}> = [
  {
    value: 'N',
    get label() {
      return erText('ui.generateWhenEmpty');
    },
  },
  {
    value: 'A',
    get label() {
      return erText('ui.alwaysGenerate');
    },
  },
];

const REFERENCE_TYPE_OPTIONS: Array<{ value: MetadataColumnReferenceType; label: string }> = [
  {
    value: '0',
    get label() {
      return erText('ui.none');
    },
  },
  {
    value: '1',
    get label() {
      return erText('ui.dataDictionaryUserOrganization');
    },
  },
  {
    value: '2',
    get label() {
      return erText('ui.jsonExpression');
    },
  },
  {
    value: '3',
    get label() {
      return erText('ui.sqlStatement');
    },
  },
  {
    value: '4',
    get label() {
      return erText('ui.compositeDataDictionary');
    },
  },
];

function readText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function readBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string')
    return ['true', 't', 'y', '1'].includes(value.trim().toLowerCase());
  return fallback;
}

function parseCheckRuleParams(value: string): Record<string, unknown> | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed: unknown = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ErDisplayError(erMessage('ui.validationParametersMustBeAJSONObject'));
  }
  return parsed as Record<string, unknown>;
}

export function MetadataColumnConfigDialog({
  open,
  column,
  onCancel,
  onSave,
}: MetadataColumnConfigDialogProps) {
  useErLocale();
  const initialBehavior = useMemo(
    () =>
      normalizeMetadataColumnBehavior(
        { ...(column?.raw ?? {}), ...(column ?? {}) },
        { propertyName: column?.propertyName, columnName: column?.name },
      ),
    [column],
  );
  const [autoCreateRule, setAutoCreateRule] = useState<MetadataColumnAutoCreateRule>('N');
  const [autoCreateCondition, setAutoCreateCondition] =
    useState<MetadataColumnAutoCreateCondition>('N');
  const [autoCreateParam, setAutoCreateParam] = useState('');
  const [referenceType, setReferenceType] = useState<MetadataColumnReferenceType>('0');
  const [referenceData, setReferenceData] = useState('');
  const [fieldLabelName, setFieldLabelName] = useState('');
  const [columnComment, setColumnComment] = useState('');
  const [sensitiveType, setSensitiveType] = useState('');
  const [checkRuleId, setCheckRuleId] = useState('');
  const [checkRuleParams, setCheckRuleParams] = useState('');
  const [lazyFetch, setLazyFetch] = useState(false);
  const [mandatory, setMandatory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useErMessageState();

  useEffect(() => {
    if (!open) return;
    setAutoCreateRule(initialBehavior.autoCreateRule ?? 'N');
    setAutoCreateCondition(initialBehavior.autoCreateCondition ?? 'N');
    setAutoCreateParam(initialBehavior.autoCreateParam ?? '');
    setReferenceType(initialBehavior.referenceType ?? '0');
    setReferenceData(initialBehavior.referenceData ?? '');
    setFieldLabelName(readText(column?.raw?.fieldLabelName ?? column?.label));
    setColumnComment(readText(column?.raw?.columnComment ?? column?.comment));
    setSensitiveType(readText(column?.raw?.sensitiveType));
    setCheckRuleId(readText(column?.raw?.checkRuleId));
    setCheckRuleParams(readText(column?.raw?.checkRuleParams));
    setLazyFetch(readBoolean(column?.raw?.lazyFetch));
    setMandatory(readBoolean(column?.raw?.mandatory, Boolean(column?.notNull)));
    setSubmitting(false);
    setError(undefined);
  }, [column, initialBehavior, open]);

  const currentBehavior = useMemo(
    () =>
      normalizeMetadataColumnBehavior(
        { referenceType, referenceData },
        { propertyName: column?.propertyName, columnName: column?.name },
      ),
    [column?.name, column?.propertyName, referenceData, referenceType],
  );

  const handleSubmit = async () => {
    if (!column) return;
    if (referenceType !== '0' && !referenceData.trim()) {
      setError(erMessage('ui.aReferenceTypeIsSelectedEnterReferenceData'));
      return;
    }
    setError(undefined);
    let parsedCheckRuleParams: Record<string, unknown> | null;
    try {
      parsedCheckRuleParams = parseCheckRuleParams(checkRuleParams);
    } catch (cause) {
      setError(
        cause instanceof SyntaxError
          ? erMessage('ui.validationParametersAreNotValidJSON')
          : (cause as Error).message,
      );
      return;
    }
    setSubmitting(true);
    try {
      await onSave(column, {
        autoCreateRule,
        autoCreateCondition,
        autoCreateParam: autoCreateRule === 'N' ? null : autoCreateParam.trim() || null,
        referenceType,
        referenceData: referenceType === '0' ? null : referenceData.trim(),
        fieldLabelName: fieldLabelName.trim() || null,
        columnComment: columnComment.trim() || null,
        sensitiveType: sensitiveType.trim() || null,
        checkRuleId: checkRuleId.trim() || null,
        checkRuleParams: parsedCheckRuleParams,
        lazyFetch,
        mandatory,
      });
      onCancel();
    } catch (cause) {
      setError(
        cause instanceof ErDisplayError
          ? cause.displayMessage
          : cause instanceof Error
            ? cause.message
            : erMessage('ui.failedToSaveMetadataColumnConfiguration'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={erText('ui.configureMetadataColumn', {
        value1: column?.name ? ` [ ${column.name} ]` : '',
      })}
      okText={erText('ui.saveConfiguration')}
      cancelText={erText('ui.cancel')}
      confirmLoading={submitting}
      maskClosable={!submitting}
      closable={!submitting}
      onCancel={onCancel}
      onOk={() => void handleSubmit()}
      width={820}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <label>
          <Typography.Text>{erText('ui.displayName')}</Typography.Text>
          <Input
            aria-label={erText('ui.displayName')}
            value={fieldLabelName}
            onChange={(event) => setFieldLabelName(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.sensitivityType')}</Typography.Text>
          <Input
            aria-label={erText('ui.sensitivityType')}
            value={sensitiveType}
            placeholder={erText('ui.optional')}
            onChange={(event) => setSensitiveType(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.generationRule2')}</Typography.Text>
          <Select
            aria-label={erText('ui.generationRule2')}
            value={autoCreateRule}
            options={AUTO_CREATE_OPTIONS}
            onChange={setAutoCreateRule}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.generationTiming')}</Typography.Text>
          <Select
            aria-label={erText('ui.generationTiming')}
            value={autoCreateCondition}
            options={AUTO_CREATE_CONDITION_OPTIONS}
            onChange={setAutoCreateCondition}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>{erText('ui.generationParameters2')}</Typography.Text>
          <Input
            aria-label={erText('ui.generationParameters2')}
            value={autoCreateParam}
            placeholder={
              autoCreateRule === 'F'
                ? erText('ui.enterAnExpression')
                : erText('ui.enterParametersForTheGenerationRuleOptional')
            }
            onChange={(event) => setAutoCreateParam(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.referenceType')}</Typography.Text>
          <Select
            aria-label={erText('ui.referenceType')}
            value={referenceType}
            options={REFERENCE_TYPE_OPTIONS}
            onChange={setReferenceType}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <div>
          <Typography.Text type="secondary">
            {erText('ui.forASimpleDataDictionaryEnterItsCodeTheSpecialValuesUserCode')}
          </Typography.Text>
        </div>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>{erText('ui.referenceData')}</Typography.Text>
          <Input.TextArea
            aria-label={erText('ui.referenceData')}
            value={referenceData}
            disabled={referenceType === '0'}
            rows={4}
            placeholder={erText(
              'ui.exampleOrderTypeUserCodeUnitCodeOrJSONSQLRequiredByTheSelectedAdvanced',
            )}
            onChange={(event) => setReferenceData(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.validationRuleID')}</Typography.Text>
          <Input
            aria-label={erText('ui.validationRuleID')}
            value={checkRuleId}
            placeholder={erText('ui.optional')}
            onChange={(event) => setCheckRuleId(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>{erText('ui.validationParameters')}</Typography.Text>
          <Input
            aria-label={erText('ui.validationParameters')}
            value={checkRuleParams}
            placeholder={erText('ui.optionalJSONIsSupported')}
            onChange={(event) => setCheckRuleParams(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>{erText('ui.columnNotes')}</Typography.Text>
          <Input.TextArea
            aria-label={erText('ui.columnNotes')}
            value={columnComment}
            rows={2}
            onChange={(event) => setColumnComment(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Switch aria-label={erText('ui.required')} checked={mandatory} onChange={setMandatory} />
          <Typography.Text>{erText('ui.required')}</Typography.Text>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Switch
            aria-label={erText('ui.lazyLoading2')}
            checked={lazyFetch}
            onChange={setLazyFetch}
          />
          <Typography.Text>{erText('ui.lazyLoading2')}</Typography.Text>
        </div>
      </div>
      {currentBehavior.reference.displayPropertyName ? (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 16 }}
          message={erText('ui.metadataQueriesDeriveDisplayProperty', {
            value1: currentBehavior.reference.displayPropertyName,
          })}
        />
      ) : null}
      {error ? <Alert type="error" showIcon style={{ marginTop: 16 }} message={error} /> : null}
    </Modal>
  );
}
