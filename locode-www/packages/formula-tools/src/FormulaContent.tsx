import { formulaToolsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { Button, Empty, Input, Spin, Tooltip } from 'antd';
import {
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { MonacoContent, type MonacoContentHandle } from '@shenbi/monaco-tools';
import { FORMULA_QUICK_VARIABLES, FORMULA_SYNTAX_ROWS } from './formula-constants';
import { getFormulaDialogService } from './formula-tools-service';
import { FormulaReferencePicker } from './FormulaReferencePicker';
import type {
  FormulaContentHandle,
  FormulaContentProps,
  FormulaExpressionValue,
  FormulaPreviewHit,
  FormulaReferenceItem,
  FormulaReferenceKind,
} from './types';

interface FormulaReferenceCard {
  kind: FormulaReferenceKind;
  title: string;
  icon: typeof UserRound;
}

const REFERENCE_CARDS: FormulaReferenceCard[] = [
  {
    kind: 'user',
    get title() {
      return formulaToolsText('selectUsers');
    },
    icon: UserRound,
  },
  {
    kind: 'organization',
    get title() {
      return formulaToolsText('selectOrganizations');
    },
    icon: Building2,
  },
  {
    kind: 'role',
    get title() {
      return formulaToolsText('selectRoles');
    },
    icon: UsersRound,
  },
  {
    kind: 'job',
    get title() {
      return formulaToolsText('selectJobs');
    },
    icon: BriefcaseBusiness,
  },
];

const REFERENCE_LABELS: Record<FormulaReferenceKind, string> = {
  get user() {
    return formulaToolsText('user');
  },
  get organization() {
    return formulaToolsText('organization');
  },
  get role() {
    return formulaToolsText('role');
  },
  get job() {
    return formulaToolsText('job');
  },
};

function getEmptyValue(value: FormulaExpressionValue | null): FormulaExpressionValue {
  return value ?? { id: '', name: '', expression: '', description: '' };
}

function getReferenceToken(item: FormulaReferenceItem): string {
  if (item.kind === 'user') {
    return `U('${item.code}')`;
  }
  if (item.kind === 'organization') {
    return `D('${item.code}')`;
  }
  if (item.kind === 'role') {
    return `RO('${item.code}')`;
  }
  return `GW('${item.code}')`;
}

function joinReferenceTokens(items: FormulaReferenceItem[]): string {
  return items.map(getReferenceToken).join(' or ');
}

function getReferenceTone(kind: FormulaReferenceKind): string {
  if (kind === 'user') {
    return 'blue';
  }
  if (kind === 'organization') {
    return 'green';
  }
  if (kind === 'role') {
    return 'purple';
  }
  return 'orange';
}

export const FormulaContent = forwardRef<FormulaContentHandle, FormulaContentProps>(
  function FormulaContent(
    {
      value,
      topUnit,
      unitCode,
      apiPrefix,
      service,
      readonly,
      readOnly,
      referenceKinds,
      open = false,
      onDraftChange,
    },
    ref,
  ) {
    useCurrentLocale();
    const [draft, setDraft] = useState<FormulaExpressionValue>(getEmptyValue(value));
    const draftRef = useRef(draft);
    const previousOpenRef = useRef(open);
    const [selectedReferences, setSelectedReferences] = useState<FormulaReferenceItem[]>([]);
    const [pickerKind, setPickerKind] = useState<FormulaReferenceKind | null>(null);
    const [previewHits, setPreviewHits] = useState<FormulaPreviewHit[]>([]);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const editorRef = useRef<MonacoContentHandle>(null);
    const activeService = service ?? getFormulaDialogService();
    const resolvedReadOnly = readOnly ?? readonly ?? false;

    const visibleReferenceCards = useMemo(
      () =>
        referenceKinds
          ? REFERENCE_CARDS.filter((card) => referenceKinds.includes(card.kind))
          : REFERENCE_CARDS,
      [referenceKinds],
    );

    useEffect(() => {
      const shouldHydrate = open && !previousOpenRef.current;
      previousOpenRef.current = open;
      if (!shouldHydrate) {
        return;
      }
      const nextDraft = getEmptyValue(value);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      setSelectedReferences([]);
      setPickerKind(null);
      setPreviewHits([]);
      setPreviewError('');
    }, [open, value]);

    useEffect(() => {
      draftRef.current = draft;
    }, [draft]);

    useImperativeHandle(
      ref,
      () => ({
        getDraft() {
          return draft;
        },
      }),
      [draft],
    );

    const expressionValid = draft.expression.trim().length > 0;
    const selectedReferencesByKind = useMemo(
      () =>
        selectedReferences.reduce<Record<FormulaReferenceKind, FormulaReferenceItem[]>>(
          (result, item) => {
            result[item.kind].push(item);
            return result;
          },
          { user: [], organization: [], role: [], job: [] },
        ),
      [selectedReferences],
    );

    const updateDraft = (patch: Partial<FormulaExpressionValue>) => {
      const nextDraft = { ...draftRef.current, ...patch };
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      onDraftChange?.(nextDraft);
    };

    const insertText = (text: string) => {
      if (!resolvedReadOnly) {
        editorRef.current?.insertText(text);
      }
    };

    const handleReferenceConfirm = (items: FormulaReferenceItem[]) => {
      if (items.length > 0) {
        insertText(joinReferenceTokens(items));
        setSelectedReferences((previous) => {
          const nextItems = previous.filter((item) => !items.some((next) => next.id === item.id));
          return [...nextItems, ...items];
        });
      }
      setPickerKind(null);
    };

    const previewUsers = async () => {
      if (!activeService.previewUsers || !draft.expression.trim()) {
        setPreviewHits([]);
        return;
      }
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const nextHits = await activeService.previewUsers({
          formula: draft.expression,
          formulaCode: draft.id,
          topUnit: draft.topUnit || topUnit,
          unitCode,
          apiPrefix,
        });
        setPreviewHits(nextHits);
      } catch (reason) {
        setPreviewHits([]);
        setPreviewError(
          reason instanceof Error ? reason.message : formulaToolsText('previewCalculationFailed'),
        );
      } finally {
        setPreviewLoading(false);
      }
    };

    return (
      <>
        <div className="formula-tools-expression">
          <div className="formula-tools-expression__main">
            <section className="formula-tools-expression__card formula-tools-expression__basic">
              <h5>
                <span />
                {formulaToolsText('basicInformation')}
              </h5>
              <label className="formula-tools-expression__field">
                <span>
                  <em>*</em> {formulaToolsText('expressionName')}
                </span>
                <Input
                  value={draft.name}
                  placeholder={formulaToolsText('enterAnExpressionName')}
                  readOnly={resolvedReadOnly}
                  onChange={(event) => updateDraft({ name: event.target.value })}
                />
              </label>
              <label className="formula-tools-expression__field">
                <span>
                  <em>*</em> {formulaToolsText('expression')}
                </span>
                <div className="formula-tools-expression__editor-shell">
                  <MonacoContent
                    ref={editorRef}
                    value={draft.expression}
                    language="formula-expression"
                    readOnly={resolvedReadOnly}
                    onChange={(expression) => updateDraft({ expression })}
                    height={126}
                  />
                  <div className="formula-tools-expression__editor-footer">
                    <span
                      className={
                        expressionValid
                          ? 'formula-tools-expression__valid'
                          : 'formula-tools-expression__muted'
                      }
                    >
                      <CheckCircle2 size={16} />
                      {expressionValid
                        ? formulaToolsText('expressionIsValid')
                        : formulaToolsText('enterExpression')}
                    </span>
                    <span>
                      {formulaToolsText('currentLength')}
                      {draft.expression.length}
                    </span>
                  </div>
                </div>
                <small>
                  {formulaToolsText('logicalOperatorsOrganizationPathsRoleReferencesAnd')}
                </small>
              </label>

              <div className="formula-tools-expression__quick">
                <span>{formulaToolsText('quickVariableInsertion')}</span>
                <div>
                  {FORMULA_QUICK_VARIABLES.map((variable) => (
                    <Tooltip key={variable.key} title={variable.description} placement="top">
                      <button
                        type="button"
                        title={formulaToolsText('insertValue', { value0: variable.label })}
                        disabled={resolvedReadOnly}
                        onClick={() => insertText(variable.key)}
                      >
                        <i
                          className={`formula-tools-expression__quick-icon formula-tools-expression__quick-icon--${variable.tone}`}
                        >
                          {variable.key}
                        </i>
                        {variable.label}
                      </button>
                    </Tooltip>
                  ))}
                </div>
              </div>

              <label className="formula-tools-expression__field">
                <span>{formulaToolsText('description')}</span>
                <Input.TextArea
                  value={draft.description}
                  maxLength={200}
                  rows={3}
                  readOnly={resolvedReadOnly}
                  placeholder={formulaToolsText('enterADescriptionOptional')}
                  onChange={(event) => updateDraft({ description: event.target.value })}
                />
                <small>{draft.description.length}/200</small>
              </label>

              <div className="formula-tools-expression__references">
                <h5>
                  <span />
                  {formulaToolsText('quickObjectReferences')}
                </h5>
                <div className="formula-tools-expression__reference-grid">
                  {visibleReferenceCards.map((card) => {
                    const ReferenceIcon = card.icon;
                    return (
                      <button
                        key={card.kind}
                        type="button"
                        disabled={resolvedReadOnly}
                        onClick={() => setPickerKind(card.kind)}
                      >
                        <ReferenceIcon size={28} />
                        <strong>{card.title}</strong>
                      </button>
                    );
                  })}
                </div>
                <div className="formula-tools-expression__selected">
                  <span>{formulaToolsText('selectedObjects')}</span>
                  <div>
                    {selectedReferences.length > 0 ? (
                      selectedReferences.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`formula-tools-expression__selected-tag formula-tools-expression__selected-tag--${getReferenceTone(
                            item.kind,
                          )}`}
                          onClick={() =>
                            setSelectedReferences((previous) =>
                              previous.filter((next) => next.id !== item.id),
                            )
                          }
                          title={formulaToolsText('removeSelectedObject')}
                        >
                          {REFERENCE_LABELS[item.kind]}：{item.name}
                          <X size={13} />
                        </button>
                      ))
                    ) : (
                      <small>{formulaToolsText('noSelectedObjects')}</small>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <aside className="formula-tools-expression__card formula-tools-expression__syntax">
              <h5>
                <span />
                {formulaToolsText('syntaxReference')}
              </h5>
              <div className="formula-tools-expression__syntax-table">
                {FORMULA_SYNTAX_ROWS.map((row) => (
                  <div key={row.syntax}>
                    <label>{row.syntax}</label>
                    <span>{row.description}</span>
                  </div>
                ))}
              </div>
              <div className="formula-tools-expression__example">
                <Lightbulb size={18} />
                <div>
                  <strong>{formulaToolsText('example')}</strong>
                  <p>D('D001') and RO('财务角色') and not U('u1001')</p>
                </div>
              </div>
            </aside>
          </div>

          <section className="formula-tools-expression__preview">
            <div className="formula-tools-expression__preview-title">
              <h5>
                <span />
                {formulaToolsText('matchingResultsPreview')}
              </h5>
              <Button
                type="primary"
                loading={previewLoading}
                icon={!previewLoading ? <RotateCcw size={15} /> : undefined}
                onClick={() => void previewUsers()}
              >
                {formulaToolsText('calculatePreview')}
              </Button>
            </div>
            {previewError ? (
              <div className="formula-tools-expression__preview-error">{previewError}</div>
            ) : null}
            <Spin spinning={previewLoading}>
              <div className="formula-tools-expression__preview-table">
                <div className="formula-tools-expression__preview-head">
                  <span>{formulaToolsText('no')}</span>
                  <span>{formulaToolsText('userCode')}</span>
                  <span>{formulaToolsText('userName')}</span>
                  <span>{formulaToolsText('loginName')}</span>
                  <span>{formulaToolsText('organization2')}</span>
                  <span>{formulaToolsText('matchSource')}</span>
                </div>
                {previewHits.map((hit, index) => (
                  <div key={`${hit.id}-${index}`}>
                    <span>{index + 1}</span>
                    <span>{hit.userCode}</span>
                    <span>{hit.userName}</span>
                    <span>{hit.loginName}</span>
                    <span>{hit.organization}</span>
                    <span>{hit.source}</span>
                  </div>
                ))}
              </div>
              {previewHits.length === 0 && !previewLoading ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={formulaToolsText('noPreviewResults')}
                />
              ) : null}
            </Spin>
            <small>
              {formulaToolsText('total')}
              {previewHits.length} {formulaToolsText('records')}
            </small>
          </section>
        </div>

        <FormulaReferencePicker
          kind={pickerKind}
          open={Boolean(pickerKind)}
          selectedItems={pickerKind ? selectedReferencesByKind[pickerKind] : []}
          topUnit={draft.topUnit || topUnit}
          unitCode={unitCode}
          apiPrefix={apiPrefix}
          service={activeService}
          onCancel={() => setPickerKind(null)}
          onConfirm={handleReferenceConfirm}
        />
      </>
    );
  },
);
