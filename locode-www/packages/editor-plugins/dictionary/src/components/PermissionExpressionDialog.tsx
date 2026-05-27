import { Button, Input, Modal } from 'antd';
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
import {
  PERMISSION_PREVIEW_HITS,
  PERMISSION_QUICK_VARIABLES,
  PERMISSION_SYNTAX_ROWS,
} from '../permission-expression-mock';
import type {
  PermissionExpression,
  PermissionReferenceItem,
  PermissionReferenceKind,
} from '../types';
import { PermissionReferencePicker } from './PermissionReferencePicker';

interface PermissionExpressionDialogProps {
  open: boolean;
  value: PermissionExpression | null;
  onCancel: () => void;
  onConfirm: (value: PermissionExpression) => void;
}

interface PermissionReferenceCard {
  kind: PermissionReferenceKind;
  title: string;
  description: string;
  icon: typeof UserRound;
}

const REFERENCE_CARDS: PermissionReferenceCard[] = [
  {
    kind: 'user',
    title: '选择用户',
    description: '点击后弹出选择器',
    icon: UserRound,
  },
  {
    kind: 'organization',
    title: '选择机构',
    description: '点击后弹出选择器',
    icon: Building2,
  },
  {
    kind: 'role',
    title: '选择角色',
    description: '点击后弹出选择器',
    icon: UsersRound,
  },
  {
    kind: 'job',
    title: '选择职务',
    description: '点击后弹出选择器',
    icon: BriefcaseBusiness,
  },
];

const REFERENCE_LABELS: Record<PermissionReferenceKind, string> = {
  user: '用户',
  organization: '机构',
  role: '角色',
  job: '职务',
};

function getReferenceToken(item: PermissionReferenceItem): string {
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

function joinReferenceTokens(items: PermissionReferenceItem[]): string {
  return items.map(getReferenceToken).join(' or ');
}

function getReferenceTone(kind: PermissionReferenceKind): string {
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

export function PermissionExpressionDialog({
  open,
  value,
  onCancel,
  onConfirm,
}: PermissionExpressionDialogProps) {
  const [draft, setDraft] = useState<PermissionExpression>(
    value ?? { id: '', name: '', expression: '', description: '' },
  );
  const [selectedReferences, setSelectedReferences] = useState<PermissionReferenceItem[]>([]);
  const [pickerKind, setPickerKind] = useState<PermissionReferenceKind | null>(null);
  const [previewVersion, setPreviewVersion] = useState(0);
  const editorRef = useRef<ExpressionMonacoEditorHandle>(null);

  useEffect(() => {
    if (!open || !value) {
      return;
    }
    setDraft({ ...value });
    setSelectedReferences([]);
    setPickerKind(null);
    setPreviewVersion(0);
  }, [open, value]);

  const expressionValid = draft.expression.trim().length > 0;
  const descriptionLength = draft.description.length;
  const selectedReferencesByKind = useMemo(
    () =>
      selectedReferences.reduce<Record<PermissionReferenceKind, PermissionReferenceItem[]>>(
        (result, item) => {
          result[item.kind].push(item);
          return result;
        },
        { user: [], organization: [], role: [], job: [] },
      ),
    [selectedReferences],
  );

  const updateDraft = (patch: Partial<PermissionExpression>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  };

  const insertText = (text: string) => {
    editorRef.current?.insertText(text);
  };

  const handleReferenceConfirm = (items: PermissionReferenceItem[]) => {
    if (items.length > 0) {
      insertText(joinReferenceTokens(items));
      setSelectedReferences((previous) => {
        const nextItems = previous.filter((item) => !items.some((next) => next.id === item.id));
        return [...nextItems, ...items];
      });
    }
    setPickerKind(null);
  };

  const removeSelectedReference = (itemId: string) => {
    setSelectedReferences((previous) => previous.filter((item) => item.id !== itemId));
  };

  return (
    <>
      <Modal
        mask={{ blur: true, closable: false }}
        width={1240}
        centered
        className="dictionary-permission-expression-modal"
        title={
          <div className="dictionary-permission-expression__title">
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
          <Button key="confirm" type="primary" onClick={() => onConfirm(draft)}>
            确定
          </Button>,
        ]}
      >
        <div className="dictionary-permission-expression">
          <div className="dictionary-permission-expression__main">
            <section className="dictionary-permission-expression__card dictionary-permission-expression__basic">
              <h3>
                <span />
                基本信息
              </h3>
              <label className="dictionary-permission-expression__field">
                <span>
                  <em>*</em> 表达式名称
                </span>
                <Input
                  value={draft.name}
                  placeholder="请输入表达式名称"
                  onChange={(event) => updateDraft({ name: event.target.value })}
                />
              </label>
              <label className="dictionary-permission-expression__field">
                <span>
                  <em>*</em> 表达式
                </span>
                <div className="dictionary-permission-expression__editor-shell">
                  <ExpressionMonacoEditor
                    ref={editorRef}
                    value={draft.expression}
                    onChange={(expression) => updateDraft({ expression })}
                    height={138}
                    className="dictionary-expression-monaco"
                  />
                  <div className="dictionary-permission-expression__editor-footer">
                    <span
                      className={
                        expressionValid
                          ? 'dictionary-permission-expression__valid'
                          : 'dictionary-permission-expression__muted'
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
              <label className="dictionary-permission-expression__field">
                <span>描述</span>
                <Input.TextArea
                  value={draft.description}
                  maxLength={200}
                  rows={3}
                  placeholder="请输入描述（选填）"
                  onChange={(event) => updateDraft({ description: event.target.value })}
                />
                <small>{descriptionLength}/200</small>
              </label>

              <div className="dictionary-permission-expression__quick">
                <span>快速插入变量</span>
                <div>
                  {PERMISSION_QUICK_VARIABLES.map((variable) => (
                    <button
                      key={variable.key}
                      type="button"
                      title={`插入 ${variable.label}`}
                      onClick={() => insertText(variable.key)}
                    >
                      <i
                        className={`dictionary-permission-expression__quick-icon dictionary-permission-expression__quick-icon--${variable.tone}`}
                      >
                        {variable.key}
                      </i>
                      {variable.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="dictionary-permission-expression__references">
                <h3>
                  <span />
                  快速引用对象
                </h3>
                <div className="dictionary-permission-expression__reference-grid">
                  {REFERENCE_CARDS.map((card) => {
                    const ReferenceIcon = card.icon;
                    return (
                      <button
                        key={card.kind}
                        type="button"
                        onClick={() => setPickerKind(card.kind)}
                      >
                        <ReferenceIcon size={28} />
                        <strong>{card.title}</strong>
                        <span>{card.description}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="dictionary-permission-expression__selected">
                  <span>已选对象</span>
                  <div>
                    {selectedReferences.length > 0 ? (
                      selectedReferences.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`dictionary-permission-expression__selected-tag dictionary-permission-expression__selected-tag--${getReferenceTone(
                            item.kind,
                          )}`}
                          onClick={() => removeSelectedReference(item.id)}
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

            <aside className="dictionary-permission-expression__card dictionary-permission-expression__syntax">
              <h3>
                <ShieldCheck size={18} />
                语法说明
              </h3>
              <div className="dictionary-permission-expression__syntax-table">
                {PERMISSION_SYNTAX_ROWS.map((row) => (
                  <div key={row.syntax}>
                    <code>{row.syntax}</code>
                    <span>{row.description}</span>
                  </div>
                ))}
              </div>
              <div className="dictionary-permission-expression__example">
                <Lightbulb size={18} />
                <div>
                  <strong>示例：</strong>
                  <p>D('D001') and RO('财务角色') and not U('u1001')</p>
                </div>
              </div>
            </aside>
          </div>

          <section className="dictionary-permission-expression__preview">
            <div className="dictionary-permission-expression__preview-title">
              <h3>
                <span />
                命中结果预览
              </h3>
              <Button
                type="primary"
                icon={<RotateCcw size={15} />}
                onClick={() => setPreviewVersion((previous) => previous + 1)}
              >
                预览计算
              </Button>
            </div>
            <div className="dictionary-permission-expression__preview-table">
              <div className="dictionary-permission-expression__preview-head">
                <span>序号</span>
                <span>用户编码</span>
                <span>用户名</span>
                <span>登录名</span>
                <span>所属机构</span>
                <span>命中来源</span>
              </div>
              {PERMISSION_PREVIEW_HITS.map((hit, index) => (
                <div key={`${hit.id}-${previewVersion}`}>
                  <span>{index + 1}</span>
                  <span>{hit.userCode}</span>
                  <span>{hit.userName}</span>
                  <span>{hit.loginName}</span>
                  <span>{hit.organization}</span>
                  <span>{hit.source}</span>
                </div>
              ))}
            </div>
            <small>共 {PERMISSION_PREVIEW_HITS.length} 条数据</small>
          </section>
        </div>
      </Modal>

      <PermissionReferencePicker
        kind={pickerKind}
        open={Boolean(pickerKind)}
        selectedItems={pickerKind ? selectedReferencesByKind[pickerKind] : []}
        onCancel={() => setPickerKind(null)}
        onConfirm={handleReferenceConfirm}
      />
    </>
  );
}
