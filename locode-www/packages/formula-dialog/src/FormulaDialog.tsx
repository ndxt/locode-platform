import { Button, Empty, Input, Modal, Spin, Tooltip } from 'antd';
import { ExpressionMonacoEditor } from '@shenbi/expression-dialog';
import type { ExpressionMonacoEditorHandle } from '@shenbi/expression-dialog';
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
import { useEffect, useMemo, useRef, useState } from 'react';
import { FORMULA_QUICK_VARIABLES, FORMULA_SYNTAX_ROWS } from './formula-constants';
import { getFormulaDialogService } from './formula-dialog-service';
import type {
  FormulaExpressionValue,
  FormulaDialogProps,
  FormulaPreviewHit,
  FormulaReferenceItem,
  FormulaReferenceKind,
} from './types';
import { FormulaReferencePicker } from './FormulaReferencePicker';

interface FormulaReferenceCard {
  kind: FormulaReferenceKind;
  title: string;
  icon: typeof UserRound;
}

const REFERENCE_CARDS: FormulaReferenceCard[] = [
  { kind: 'user', title: '选择用户', icon: UserRound },
  { kind: 'organization', title: '选择机构', icon: Building2 },
  { kind: 'role', title: '选择角色', icon: UsersRound },
  { kind: 'job', title: '选择职务', icon: BriefcaseBusiness },
];

const REFERENCE_LABELS: Record<FormulaReferenceKind, string> = {
  user: '用户',
  organization: '机构',
  role: '角色',
  job: '职务',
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

export function FormulaDialog({
  open,
  value,
  topUnit,
  unitCode,
  apiPrefix,
  service,
  readonly,
  readOnly,
  referenceKinds,
  onCancel,
  onConfirm,
}: FormulaDialogProps) {
  const [draft, setDraft] = useState<FormulaExpressionValue>(getEmptyValue(value));
  const [selectedReferences, setSelectedReferences] = useState<FormulaReferenceItem[]>([]);
  const [pickerKind, setPickerKind] = useState<FormulaReferenceKind | null>(null);
  const [previewHits, setPreviewHits] = useState<FormulaPreviewHit[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const editorRef = useRef<ExpressionMonacoEditorHandle>(null);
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
    if (!open) {
      return;
    }
    setDraft(getEmptyValue(value));
    setSelectedReferences([]);
    setPickerKind(null);
    setPreviewHits([]);
    setPreviewError('');
  }, [open, value]);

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
    setDraft((previous) => ({ ...previous, ...patch }));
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
      setPreviewError(reason instanceof Error ? reason.message : '预览计算失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  const confirmDraft = async () => {
    setConfirming(true);
    try {
      await onConfirm(draft);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <>
      <Modal
        mask={{ blur: true, closable: false }}
        width={1240}
        centered
        className="formula-dialog-expression-modal expression-dialog-modal"
        title={
          <div className="formula-dialog-expression__title">
            <strong>修改权限表达式</strong>
            <span>通过表达式组合组织、角色、岗位等条件，定义权限范围</span>
          </div>
        }
        open={open}
        onCancel={onCancel}
        footer={[
          <Button key="cancel" onClick={onCancel}>
            取消
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={confirming}
            disabled={resolvedReadOnly}
            onClick={() => void confirmDraft()}
          >
            确定
          </Button>,
        ]}
      >
        <div className="formula-dialog-expression">
          <div className="formula-dialog-expression__main">
            <section className="formula-dialog-expression__card formula-dialog-expression__basic">
              <h3>
                <span />
                基本信息
              </h3>
              <label className="formula-dialog-expression__field">
                <span>
                  <em>*</em> 表达式名称
                </span>
                <Input
                  value={draft.name}
                  placeholder="请输入表达式名称"
                  readOnly={resolvedReadOnly}
                  onChange={(event) => updateDraft({ name: event.target.value })}
                />
              </label>
              <label className="formula-dialog-expression__field">
                <span>
                  <em>*</em> 表达式
                </span>
                <div className="formula-dialog-expression__editor-shell">
                  <ExpressionMonacoEditor
                    ref={editorRef}
                    value={draft.expression}
                    readOnly={resolvedReadOnly}
                    onChange={(expression) => updateDraft({ expression })}
                    height={138}
                    className="formula-expression-monaco"
                  />
                  <div className="formula-dialog-expression__editor-footer">
                    <span
                      className={
                        expressionValid
                          ? 'formula-dialog-expression__valid'
                          : 'formula-dialog-expression__muted'
                      }
                    >
                      <CheckCircle2 size={16} />
                      {expressionValid ? '表达式有效' : '请输入表达式'}
                    </span>
                    <span>当前长度：{draft.expression.length}</span>
                  </div>
                </div>
                <small>支持逻辑运算、机构路径、角色和岗位引用</small>
              </label>

              <div className="formula-dialog-expression__quick">
                <span>快速插入变量</span>
                <div>
                  {FORMULA_QUICK_VARIABLES.map((variable) => (
                    <Tooltip key={variable.key} title={variable.description} placement="top">
                      <button
                        type="button"
                        title={`插入 ${variable.label}`}
                        disabled={resolvedReadOnly}
                        onClick={() => insertText(variable.key)}
                      >
                        <i
                          className={`formula-dialog-expression__quick-icon formula-dialog-expression__quick-icon--${variable.tone}`}
                        >
                          {variable.key}
                        </i>
                        {variable.label}
                      </button>
                    </Tooltip>
                  ))}
                </div>
              </div>

              <label className="formula-dialog-expression__field">
                <span>描述</span>
                <Input.TextArea
                  value={draft.description}
                  maxLength={200}
                  rows={3}
                  readOnly={resolvedReadOnly}
                  placeholder="请输入描述（选填）"
                  onChange={(event) => updateDraft({ description: event.target.value })}
                />
                <small>{draft.description.length}/200</small>
              </label>

              <div className="formula-dialog-expression__references">
                <h3>
                  <span />
                  快速引用对象
                </h3>
                <div className="formula-dialog-expression__reference-grid">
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
                <div className="formula-dialog-expression__selected">
                  <span>已选对象</span>
                  <div>
                    {selectedReferences.length > 0 ? (
                      selectedReferences.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`formula-dialog-expression__selected-tag formula-dialog-expression__selected-tag--${getReferenceTone(
                            item.kind,
                          )}`}
                          onClick={() =>
                            setSelectedReferences((previous) =>
                              previous.filter((next) => next.id !== item.id),
                            )
                          }
                          title="移除已选对象"
                        >
                          {REFERENCE_LABELS[item.kind]}：{item.name}
                          <X size={13} />
                        </button>
                      ))
                    ) : (
                      <small>暂无已选对象</small>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <aside className="formula-dialog-expression__card formula-dialog-expression__syntax">
              <h3>
                <ShieldCheck size={18} />
                语法说明
              </h3>
              <div className="formula-dialog-expression__syntax-table">
                {FORMULA_SYNTAX_ROWS.map((row) => (
                  <div key={row.syntax}>
                    <code>{row.syntax}</code>
                    <span>{row.description}</span>
                  </div>
                ))}
              </div>
              <div className="formula-dialog-expression__example">
                <Lightbulb size={18} />
                <div>
                  <strong>示例：</strong>
                  <p>D('D001') and RO('财务角色') and not U('u1001')</p>
                </div>
              </div>
            </aside>
          </div>

          <section className="formula-dialog-expression__preview">
            <div className="formula-dialog-expression__preview-title">
              <h3>
                <span />
                命中结果预览
              </h3>
              <Button
                type="primary"
                loading={previewLoading}
                icon={!previewLoading ? <RotateCcw size={15} /> : undefined}
                onClick={() => void previewUsers()}
              >
                预览计算
              </Button>
            </div>
            {previewError ? (
              <div className="formula-dialog-expression__preview-error">{previewError}</div>
            ) : null}
            <Spin spinning={previewLoading}>
              <div className="formula-dialog-expression__preview-table">
                <div className="formula-dialog-expression__preview-head">
                  <span>序号</span>
                  <span>用户编码</span>
                  <span>用户名</span>
                  <span>登录名</span>
                  <span>所属机构</span>
                  <span>命中来源</span>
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
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无预览结果" />
              ) : null}
            </Spin>
            <small>共 {previewHits.length} 条数据</small>
          </section>
        </div>
      </Modal>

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
}
