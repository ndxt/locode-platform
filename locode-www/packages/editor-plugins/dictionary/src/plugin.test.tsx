import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DictionaryManagementView } from './components/DictionaryManagementView';
import { PermissionExpressionsView } from './components/PermissionExpressionsView';
import { ValidationRulesView } from './components/ValidationRulesView';
import { createDictionaryPlugin } from './plugin';

const DETAIL_SCROLL_TO_END = 35964;

vi.mock('antd', async () => {
  const actual = await vi.importActual<typeof import('antd')>('antd');
  return {
    ...actual,
    message: {
      ...actual.message,
      success: vi.fn(),
      warning: vi.fn(),
    },
  };
});

vi.mock('@shenbi/expression-dialog', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  return {
    ExpressionDialog: ({
      open,
      value,
      variables = [],
      onCancel,
      onConfirm,
    }: {
      open: boolean;
      value: string;
      variables?: Array<{ name?: string; key?: string }>;
      onCancel: () => void;
      onConfirm: (value: string) => void;
    }) => {
      const [draft, setDraft] = React.useState(value);
      React.useEffect(() => {
        if (open) {
          setDraft(value);
        }
      }, [open, value]);
      if (!open) {
        return null;
      }
      const append = (text: string) => setDraft((previous) => `${previous}${text}`);
      return (
        <div className="expression-dialog-modal">
          <h2>规则表达式</h2>
          <textarea
            aria-label="规则表达式编辑器"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="button" title="插入 and" onClick={() => append(' and ')}>
            and
          </button>
          <button type="button">数值计算</button>
          <button type="button">字符串计算</button>
          <button type="button" onClick={() => append('strlen()')}>
            strlen
          </button>
          <button type="button">变量</button>
          {variables.map((variable, index) => {
            const variableName = variable.name ?? variable.key ?? String(index);
            return (
              <button
                key={`${variableName}-${index}`}
                type="button"
                onClick={() => append(variableName)}
              >
                {variableName}
              </button>
            );
          })}
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="button" onClick={() => onConfirm(draft)}>
            确定
          </button>
        </div>
      );
    },
    ExpressionMonacoEditor: React.forwardRef<
      { focus: () => void; insertText: (text: string) => void },
      { value: string; onChange: (value: string) => void }
    >(function MockExpressionMonacoEditor({ value, onChange }, ref) {
      React.useImperativeHandle(
        ref,
        () => ({
          focus: vi.fn(),
          insertText: (text: string) => onChange(`${value}${text}`),
        }),
        [onChange, value],
      );
      return (
        <textarea
          aria-label="规则表达式编辑器"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    }),
  };
});

vi.mock('@shenbi/formula-dialog', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  const references = {
    user: [
      {
        id: 'permission-ref-user-bod',
        kind: 'user',
        code: 'UyMvOXn7',
        name: '孟波波',
        meta: { loginName: 'bod', unitCode: '财务部' },
      },
    ],
    organization: [
      {
        id: 'permission-ref-org-finance',
        kind: 'organization',
        code: 'FINANCE',
        name: '财务部',
        meta: { parentUnit: '华东大区', unitType: '部门' },
      },
    ],
    role: [
      {
        id: 'permission-ref-role-finance',
        kind: 'role',
        code: '财务角色',
        name: '财务角色',
        meta: { roleType: '系统角色' },
      },
    ],
    job: [
      {
        id: 'permission-ref-job-manager',
        kind: 'job',
        code: 'JOB-MGR-001',
        name: '部门经理',
        meta: { parentCode: '管理类', dataStatus: 'T' },
      },
    ],
  } as const;
  const quickVariables = [
    {
      key: 'L',
      label: '上一节点',
      tone: 'blue',
      description: 'L：表示上一次运行到本节点的用户或者机构',
    },
    {
      key: 'P',
      label: '前一节点',
      tone: 'green',
      description: 'P：表示前面一个节点的用户或者机构',
    },
    {
      key: 'C',
      label: '发起人',
      tone: 'orange',
      description: 'C：表示参数指定的（提交的）人或者机构',
    },
    { key: 'F', label: '本节点机构', tone: 'purple', description: 'F：表示流程的户和机构' },
    {
      key: 'N',
      label: '本节点计算结果',
      tone: 'cyan',
      description: 'N：表示节点机构表达式计算的结果',
    },
  ];
  const syntaxRows = [
    { syntax: 'D(机构表达式)', description: '根据机构代码过滤' },
    { syntax: 'DT("角色代码常量")', description: '根据机构类型过滤，可传多个常量' },
    { syntax: 'RO("系统角色代码常量")', description: '根据用户角色过滤，可传多个常量' },
  ];
  const getToken = (item: { kind: string; code: string }) => {
    if (item.kind === 'user') return `U('${item.code}')`;
    if (item.kind === 'organization') return `D('${item.code}')`;
    if (item.kind === 'role') return `RO('${item.code}')`;
    return `GW('${item.code}')`;
  };
  const formulaExpressions = [
    {
      id: 'permission-expression-test-dw',
      name: '\u6d4b\u8bd5DW',
      expression: "DW('ctm')",
      description: 'ctm',
    },
    {
      id: 'permission-expression-parent-department',
      name: '\u4e0a\u7ea7\u4e00\u822c\u90e8\u95e8',
      expression: "D('D4BtpSxJ' -- 'A')",
      description: '',
    },
    {
      id: 'permission-expression-current-department',
      name: '\u5f53\u524d\u90e8\u95e8',
      expression: "D('D4BtpSxJ')",
      description: '',
    },
    {
      id: 'permission-expression-peer-review',
      name: '\u540c\u884c\u8bc4\u5ba1',
      expression: 'D(C-1+1)!D(C)',
      description: '',
    },
  ];
  const normalizeFormula = (value: any) => ({
    id: value.id || 'permission-expression-created-' + Date.now().toString(36),
    name: value.name,
    expression: value.expression,
    description: value.description ?? '',
  });
  return {
    getFormulaDialogService: () => ({
      listFormulas: () =>
        Promise.resolve(formulaExpressions.map((expression) => ({ ...expression }))),
      createFormula: (value: any) => Promise.resolve(normalizeFormula(value)),
      updateFormula: (value: any) => Promise.resolve(normalizeFormula(value)),
      deleteFormula: () => Promise.resolve(),
    }),
    FormulaDialog: ({ open, value, onCancel, onConfirm }: any) => {
      const [draft, setDraft] = React.useState(
        value ?? { id: '', name: '', expression: '', description: '' },
      );
      const [pickerKind, setPickerKind] = React.useState<keyof typeof references | null>(null);
      const [selected, setSelected] = React.useState<any[]>([]);
      const [preview, setPreview] = React.useState(false);
      React.useEffect(() => {
        if (open) {
          setDraft(value ?? { id: '', name: '', expression: '', description: '' });
          setPickerKind(null);
          setSelected([]);
          setPreview(false);
        }
      }, [open, value]);
      if (!open) return null;
      const append = (text: string) =>
        setDraft((previous: any) => ({ ...previous, expression: `${previous.expression}${text}` }));
      const confirmReference = (item: any) => {
        append(getToken(item));
        setSelected((previous) => [...previous.filter((next) => next.id !== item.id), item]);
        setPickerKind(null);
      };
      return (
        <>
          <div className="dictionary-permission-expression-modal">
            <h2>修改权限表达式</h2>
            <label>
              表达式名称
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <textarea
              aria-label="规则表达式编辑器"
              value={draft.expression}
              onChange={(event) => setDraft({ ...draft, expression: event.target.value })}
            />
            <div>语法说明</div>
            {syntaxRows.map((row) => (
              <div key={row.syntax}>
                {row.syntax}
                {row.description}
              </div>
            ))}
            <div>快速插入变量</div>
            {quickVariables.map((variable) => (
              <button
                key={variable.key}
                type="button"
                title={`插入 ${variable.label}`}
                onClick={() => append(variable.key)}
              >
                {variable.label}
              </button>
            ))}
            <textarea
              placeholder="请输入描述（选填）"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
            <div>快速引用对象</div>
            <button type="button" onClick={() => setPickerKind('user')}>
              选择用户
            </button>
            <button type="button" onClick={() => setPickerKind('organization')}>
              选择机构
            </button>
            <button type="button" onClick={() => setPickerKind('role')}>
              选择角色
            </button>
            <button type="button" onClick={() => setPickerKind('job')}>
              选择职务
            </button>
            {selected.length > 0 ? (
              selected.map((item) => (
                <span key={item.id}>
                  {item.kind === 'user'
                    ? '用户'
                    : item.kind === 'organization'
                      ? '机构'
                      : item.kind === 'role'
                        ? '角色'
                        : '职务'}
                  ：{item.name}
                </span>
              ))
            ) : (
              <small>暂无已选对象</small>
            )}
            <div>命中结果预览</div>
            <button type="button" onClick={() => setPreview(true)}>
              预览计算
            </button>
            {preview ? (
              <div>
                <span>UyMvOXn7</span>
                <span>孟波波</span>
                <span>角色：财务角色</span>
              </div>
            ) : null}
            <button type="button" onClick={onCancel}>
              取消
            </button>
            <button type="button" onClick={() => onConfirm(draft)}>
              确定
            </button>
          </div>
          {pickerKind ? (
            <div className="dictionary-permission-picker-modal">
              <h2>
                {pickerKind === 'user'
                  ? '选择用户'
                  : pickerKind === 'organization'
                    ? '选择机构'
                    : pickerKind === 'role'
                      ? '选择角色'
                      : '选择职务'}
              </h2>
              {references[pickerKind].map((item) => (
                <button key={item.id} type="button" onClick={() => confirmReference(item)}>
                  {item.name}
                </button>
              ))}
              <button type="button" onClick={() => setPickerKind(null)}>
                确定并插入表达式
              </button>
            </div>
          ) : null}
        </>
      );
    },
  };
});

beforeAll(() => {
  const originalGetComputedStyle = window.getComputedStyle;
  Object.defineProperty(window, 'getComputedStyle', {
    writable: true,
    value: (element: Element) => originalGetComputedStyle(element),
  });

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverMock,
  });
});

afterEach(() => {
  cleanup();
});

function clickCatalogRow(catalogName: string) {
  const catalogNameText = screen.getByText(catalogName);
  const catalogRow = catalogNameText.closest('.dictionary-catalog-table__row') as HTMLElement;
  fireEvent.click(catalogRow);
}

function getDetailRowByText(text: string): HTMLElement {
  const detailTable = screen.getByTestId('dictionary-detail-table');
  const detailText = within(detailTable).getAllByText(text)[0];
  return detailText.closest('.dictionary-detail-table__row') as HTMLElement;
}

function getDetailRowTexts(): string[] {
  return Array.from(document.querySelectorAll('.dictionary-detail-table__row')).map(
    (row) => row.textContent ?? '',
  );
}

function getDetailRowOrders(): string[] {
  return Array.from(document.querySelectorAll('.dictionary-detail-table__order-number')).map(
    (order) => order.textContent ?? '',
  );
}

function getDetailVirtualSpacer(): HTMLElement {
  return document.querySelector('.dictionary-detail-table__virtual-spacer') as HTMLElement;
}

function scrollDetailTableTo(scrollTop: number) {
  const detailBody = document.querySelector('.dictionary-detail-table__body') as HTMLElement;
  detailBody.scrollTop = scrollTop;
  fireEvent.scroll(detailBody);
}

function getDetailOrderCellByText(text: string): HTMLElement {
  return getDetailRowByText(text).querySelector('.dictionary-detail-table__order') as HTMLElement;
}

function createDragDataTransfer() {
  return {
    dropEffect: '',
    effectAllowed: '',
    getData: vi.fn(),
    setData: vi.fn(),
  };
}

function dragDetailRow(sourceRow: HTMLElement, targetRow: HTMLElement, offsetY: number) {
  const top = 100;
  const height = 36;
  Object.defineProperty(targetRow, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      bottom: top + height,
      height,
      left: 0,
      right: 800,
      top,
      width: 800,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }),
  });

  const dataTransfer = createDragDataTransfer();
  const dragStartEvent = createEvent.dragStart(sourceRow, { dataTransfer });
  const dragOverEvent = createEvent.dragOver(targetRow, { dataTransfer });
  const dropEvent = createEvent.drop(targetRow, { dataTransfer });

  Object.defineProperty(dragStartEvent, 'clientY', { value: top + offsetY });
  Object.defineProperty(dragOverEvent, 'clientY', { value: top + offsetY });
  Object.defineProperty(dropEvent, 'clientY', { value: top + offsetY });

  fireEvent(sourceRow, dragStartEvent);
  fireEvent(targetRow, dragOverEvent);
  fireEvent(targetRow, dropEvent);
}

function openSelectByPlaceholder(placeholder: string, index = 0) {
  const placeholderText =
    index < 0
      ? screen.getAllByText(placeholder).at(index)
      : screen.getAllByText(placeholder)[index];
  const selector = placeholderText.closest('.ant-select') as HTMLElement;
  fireEvent.mouseDown(selector.querySelector('input') ?? selector);
}

function getValidationListRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll('.dictionary-validation-list-table__row'));
}

function getValidationListCategoryTitles(): string[] {
  return Array.from(document.querySelectorAll('.dictionary-validation-list-table__category')).map(
    (category) => category.getAttribute('title') ?? '',
  );
}

function openExpressionDialog() {
  fireEvent.click(screen.getAllByTitle('编辑脚本').at(-1) as HTMLElement);
}

function openFormulaDialog() {
  fireEvent.click(screen.getAllByTitle('\u7f16\u8f91\u8868\u8fbe\u5f0f').at(-1) as HTMLElement);
}

function getPermissionExpressionModal(): HTMLElement {
  return document.querySelector('.dictionary-permission-expression-modal') as HTMLElement;
}

function getPermissionPickerModal(): HTMLElement {
  return document.querySelector('.dictionary-permission-picker-modal') as HTMLElement;
}

describe('createDictionaryPlugin', () => {
  it('contributes dictionary activity, sidebar panel, and workbench views', () => {
    const plugin = createDictionaryPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'dictionary',
    });
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
  });

  it('registers dictionary.dict as the first management view', () => {
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes?.workbenchViews?.[0];
    const rendered = view?.render?.({} as never);

    expect(view?.id).toBe('dictionary.dict');
    expect((rendered as { type?: unknown }).type).toBe(DictionaryManagementView);
  });

  it('registers dictionary.validation as the validation rules view', () => {
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes?.workbenchViews?.find(
      (workbenchView) => workbenchView.id === 'dictionary.validation',
    );
    const rendered = view?.render?.({} as never);

    expect(view?.label).toBe('校验规则');
    expect((rendered as { type?: unknown }).type).toBe(ValidationRulesView);
  });

  it('registers dictionary.permissionExpression as the permission expressions view', () => {
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes?.workbenchViews?.find(
      (workbenchView) => workbenchView.id === 'dictionary.permissionExpression',
    );
    const rendered = view?.render?.({} as never);

    expect(view?.label).toBe('权限表达式');
    expect((rendered as { type?: unknown }).type).toBe(PermissionExpressionsView);
  });
});

describe('ValidationRulesView', () => {
  it('renders the split rule list and default rule detail', () => {
    render(<ValidationRulesView />);

    expect(screen.getByTestId('validation-rules')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入规则名称')).toBeTruthy();
    expect(screen.getByText('校验规则列表')).toBeTruthy();

    const ruleTable = screen.getByTestId('validation-rule-table');
    expect(within(ruleTable).getByText('值不能为空')).toBeTruthy();
    expect(within(ruleTable).getByText('数值范围')).toBeTruthy();
    expect(within(ruleTable).getByText('手机号码')).toBeTruthy();
    expect(within(ruleTable).queryByText('字符串校验')).toBeNull();
    expect(within(ruleTable).getAllByTitle('字符串校验').length).toBeGreaterThan(0);
    expect(screen.queryByPlaceholderText('请输入规则ID')).toBeNull();
    expect(getValidationListCategoryTitles().slice(0, 4)).toEqual([
      '字符串校验',
      '字符串校验',
      '字符串校验',
      '字符串校验',
    ]);
    expect(screen.getAllByText('C59wRaGzSTKG6P8vH3kJ2A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('!isEmpty(checkValue)').length).toBeGreaterThan(0);
  });

  it('filters validation rules by name and category, then resets', () => {
    render(<ValidationRulesView />);

    fireEvent.change(screen.getByPlaceholderText('请输入规则名称'), {
      target: { value: '身份证' },
    });
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    const ruleTable = screen.getByTestId('validation-rule-table');
    expect(within(ruleTable).getByText('身份证号码')).toBeTruthy();
    expect(within(ruleTable).queryByText('email')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /重置/ }));
    openSelectByPlaceholder('请选择规则类别');
    fireEvent.click(screen.getAllByText('业务类型').at(-1) as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    expect(within(ruleTable).getAllByText('email').length).toBeGreaterThan(0);
    expect(within(ruleTable).queryByText('数值范围')).toBeNull();
    expect(getValidationListCategoryTitles().every((title) => title === '业务类型')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /重置/ }));
    expect(within(ruleTable).getByText('数值范围')).toBeTruthy();
    expect(getValidationListRows()[0].textContent).toContain('值不能为空');
  });

  it('adds a validation rule from the right detail panel', () => {
    render(<ValidationRulesView />);

    fireEvent.click(screen.getByTitle('新增规则'));
    expect(screen.queryByPlaceholderText('请输入规则ID')).toBeNull();
    fireEvent.change(screen.getByDisplayValue('新建校验规则'), {
      target: { value: '自定义校验' },
    });
    openSelectByPlaceholder('请选择规则类别', -1);
    fireEvent.click(screen.getAllByText('字符串校验').at(-1) as HTMLElement);
    openSelectByPlaceholder('请选择字段类型');
    fireEvent.click(screen.getAllByText('字符串').at(-1) as HTMLElement);
    openExpressionDialog();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: 'regexMatch(param1, checkValue)' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    fireEvent.change(screen.getByPlaceholderText('请输入不符合提示信息'), {
      target: { value: '格式不正确' },
    });
    fireEvent.change(screen.getByPlaceholderText('请输入说明'), {
      target: { value: '新增测试规则' },
    });
    fireEvent.click(screen.getByTitle('保存规则'));

    const ruleTable = screen.getByTestId('validation-rule-table');
    expect(within(ruleTable).getByText('自定义校验')).toBeTruthy();
    expect(screen.getByText('新增测试规则')).toBeTruthy();
  });

  it('edits a script in the expression dialog with helpers', () => {
    render(<ValidationRulesView />);

    fireEvent.click(screen.getByText('数值范围').closest('[role="button"]') as HTMLElement);
    fireEvent.click(screen.getByTitle('编辑规则信息'));
    openExpressionDialog();

    expect(screen.getAllByText('规则表达式').length).toBeGreaterThan(0);
    expect(screen.getByText('数值计算')).toBeTruthy();
    expect(screen.getByText('变量')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: 'checkValue > param1' },
    });
    fireEvent.click(screen.getByTitle('插入 and'));
    fireEvent.click(screen.getByText('字符串计算'));
    fireEvent.click(screen.getByText('strlen'));
    fireEvent.click(screen.getByText('变量'));
    fireEvent.click(screen.getAllByText('param2').at(-1) as HTMLElement);
    fireEvent.click(screen.getAllByRole('button', { name: /取\s*消/ }).at(-1) as HTMLElement);

    expect(
      screen.getAllByText('checkValue >= param1 and checkValue<=param2').length,
    ).toBeGreaterThan(0);

    openExpressionDialog();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: 'checkValue > param1' },
    });
    fireEvent.click(screen.getByTitle('插入 and'));
    fireEvent.click(screen.getByText('字符串计算'));
    fireEvent.click(screen.getByText('strlen'));
    fireEvent.click(screen.getByText('变量'));
    fireEvent.click(screen.getAllByText('param2').at(-1) as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));

    expect(screen.getAllByText('checkValue > param1 and strlen()param2').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTitle('保存规则'));
    expect(
      within(screen.getByTestId('validation-rule-table')).getByText(
        'checkValue > param1 and strlen()param2',
      ),
    ).toBeTruthy();
  });

  it('edits and deletes a validation rule from the right detail panel', () => {
    render(<ValidationRulesView />);

    fireEvent.click(screen.getAllByText('email')[0].closest('[role="button"]') as HTMLElement);
    fireEvent.click(screen.getByTitle('编辑规则信息'));
    fireEvent.change(screen.getAllByDisplayValue('email')[0], {
      target: { value: '邮箱地址' },
    });
    fireEvent.click(screen.getByTitle('保存规则'));

    expect(screen.getAllByText('邮箱地址').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTitle('删除规则'));
    expect(screen.queryByText('邮箱地址')).toBeNull();
    expect(
      within(screen.getByTestId('validation-rule-table')).getByText('值不能为空'),
    ).toBeTruthy();
  });

  it('blocks saving a validation rule when required fields are missing', () => {
    render(<ValidationRulesView />);

    fireEvent.click(screen.getByTitle('新增规则'));
    fireEvent.change(screen.getByDisplayValue('新建校验规则'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByTitle('保存规则'));

    const nameInput = document.querySelector(
      '.dictionary-validation-detail__name-input',
    ) as HTMLInputElement;
    expect(nameInput.value).toBe('');
    expect(
      within(screen.getByTestId('validation-rule-table')).queryByText('新建校验规则'),
    ).toBeNull();
  });
});

describe('PermissionExpressionsView', () => {
  it('renders the split expression list and default detail', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    expect(screen.getByTestId('permission-expressions')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入表达式名称')).toBeTruthy();
    expect(screen.getByText('权限表达式列表')).toBeTruthy();

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(within(expressionTable).getByText('测试DW')).toBeTruthy();
    expect(within(expressionTable).getByText('上级一般部门')).toBeTruthy();
    expect(within(expressionTable).getByText("DW('ctm')")).toBeTruthy();
    expect(screen.getByText('ctm')).toBeTruthy();
  });

  it('filters permission expressions by name, then resets', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.change(screen.getByPlaceholderText('请输入表达式名称'), {
      target: { value: '当前' },
    });
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(within(expressionTable).getByText('当前部门')).toBeTruthy();
    expect(within(expressionTable).queryByText('测试DW')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /重置/ }));
    expect(within(expressionTable).getByText('测试DW')).toBeTruthy();
  });

  it('adds a permission expression from the right detail panel', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByTitle('新增权限表达式'));
    fireEvent.change(screen.getByDisplayValue('新建权限表达式'), {
      target: { value: '自定义权限' },
    });
    openFormulaDialog();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: "D('CUSTOM')" },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    fireEvent.change(screen.getByPlaceholderText('请输入描述'), {
      target: { value: '新增权限描述' },
    });
    fireEvent.click(screen.getByTitle('保存权限表达式'));

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(await within(expressionTable).findByText('\u81ea\u5b9a\u4e49\u6743\u9650')).toBeTruthy();
    expect(within(expressionTable).getByText("D('CUSTOM')")).toBeTruthy();
    expect(screen.getByText('新增权限描述')).toBeTruthy();
  });

  it('edits a permission expression through the expression dialog', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByText('当前部门').closest('[role="button"]') as HTMLElement);
    fireEvent.click(screen.getByTitle('编辑权限表达式信息'));
    openFormulaDialog();
    expect(screen.getByText('修改权限表达式')).toBeTruthy();
    expect(screen.getByText('语法说明')).toBeTruthy();
    expect(screen.getByText('快速插入变量')).toBeTruthy();
    expect(screen.getByText('快速引用对象')).toBeTruthy();
    expect(screen.getByText('命中结果预览')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: "D('CANCEL')" },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /取\s*消/ }).at(-1) as HTMLElement);

    expect(screen.getAllByText("D('D4BtpSxJ')").length).toBeGreaterThan(0);

    openFormulaDialog();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: "D('UPDATED')" },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    fireEvent.change(
      document.querySelector('.dictionary-permission-detail__name-input') as HTMLInputElement,
      {
        target: { value: '当前组织' },
      },
    );
    fireEvent.click(screen.getByTitle('保存权限表达式'));

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(await within(expressionTable).findByText('\u5f53\u524d\u7ec4\u7ec7')).toBeTruthy();
    expect(within(expressionTable).getByText("D('UPDATED')")).toBeTruthy();
  });

  it('edits permission name, expression, and description inside the dedicated dialog', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByText('上级一般部门').closest('[role="button"]') as HTMLElement);
    fireEvent.click(screen.getByTitle('编辑权限表达式信息'));
    openFormulaDialog();

    const modal = getPermissionExpressionModal();
    fireEvent.change(within(modal).getByDisplayValue('上级一般部门'), {
      target: { value: '上级财务部门' },
    });
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: "D('FINANCE')" },
    });
    fireEvent.change(within(modal).getByPlaceholderText('请输入描述（选填）'), {
      target: { value: '限制在财务部门' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: /确\s*定/ }));
    fireEvent.click(screen.getByTitle('保存权限表达式'));

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(
      await within(expressionTable).findByText('\u4e0a\u7ea7\u8d22\u52a1\u90e8\u95e8'),
    ).toBeTruthy();
    expect(within(expressionTable).getByText("D('FINANCE')")).toBeTruthy();
    expect(screen.getAllByText('限制在财务部门').length).toBeGreaterThan(0);
  });

  it('opens and saves the dedicated dialog from the readonly expression area', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getAllByRole('button', { name: /编辑表达式/ }).at(-1) as HTMLElement);
    expect(screen.getByText('修改权限表达式')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('规则表达式编辑器'), {
      target: { value: "DW('ctm') and RO('财务角色')" },
    });
    fireEvent.click(
      within(getPermissionExpressionModal()).getByRole('button', { name: /确\s*定/ }),
    );

    const expressionTable = screen.getByTestId('permission-expression-table');
    expect(
      await within(expressionTable).findByText("DW('ctm') and RO('\u8d22\u52a1\u89d2\u8272')"),
    ).toBeTruthy();
    expect(screen.getAllByText("DW('ctm') and RO('财务角色')").length).toBeGreaterThan(0);
  });

  it('inserts quick variables and permission references in the dedicated dialog', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByTitle('新增权限表达式'));
    openFormulaDialog();

    const expressionEditor = screen.getByLabelText('规则表达式编辑器');
    fireEvent.change(expressionEditor, { target: { value: '' } });
    fireEvent.click(screen.getByTitle('插入 发起人'));
    expect((expressionEditor as HTMLTextAreaElement).value).toBe('C');

    fireEvent.click(screen.getByRole('button', { name: /选择角色/ }));
    let picker = getPermissionPickerModal();
    expect(within(picker).getByText('选择角色')).toBeTruthy();
    fireEvent.click(within(picker).getByText('财务角色'));
    fireEvent.click(within(picker).getByRole('button', { name: /确定并插入表达式/ }));
    expect((expressionEditor as HTMLTextAreaElement).value).toBe("CRO('财务角色')");
    expect(screen.getAllByText('角色：财务角色').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /选择用户/ }));
    picker = getPermissionPickerModal();
    expect(within(picker).getByText('选择用户')).toBeTruthy();
    fireEvent.click(within(picker).getByText('孟波波'));
    fireEvent.click(within(picker).getByRole('button', { name: /确定并插入表达式/ }));
    expect((expressionEditor as HTMLTextAreaElement).value).toBe("CRO('财务角色')U('UyMvOXn7')");
    expect(screen.getByText('用户：孟波波')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /选择机构/ }));
    picker = getPermissionPickerModal();
    expect(within(picker).getByText('选择机构')).toBeTruthy();
    fireEvent.click(within(picker).getAllByText('财务部').at(-1) as HTMLElement);
    fireEvent.click(within(picker).getByRole('button', { name: /确定并插入表达式/ }));
    expect((expressionEditor as HTMLTextAreaElement).value).toBe(
      "CRO('财务角色')U('UyMvOXn7')D('FINANCE')",
    );
    expect(screen.getByText('机构：财务部')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /选择职务/ }));
    picker = getPermissionPickerModal();
    expect(within(picker).getByText('选择职务')).toBeTruthy();
    fireEvent.click(within(picker).getAllByText('部门经理')[0]);
    fireEvent.click(within(picker).getByRole('button', { name: /确定并插入表达式/ }));
    expect((expressionEditor as HTMLTextAreaElement).value).toBe(
      "CRO('财务角色')U('UyMvOXn7')D('FINANCE')GW('JOB-MGR-001')",
    );
    expect(screen.getByText('职务：部门经理')).toBeTruthy();
  });

  it('renders mock preview results in the dedicated permission dialog', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByTitle('编辑权限表达式信息'));
    openFormulaDialog();

    const modal = getPermissionExpressionModal();
    fireEvent.click(within(modal).getByRole('button', { name: /预览计算/ }));
    expect(within(modal).getByText('UyMvOXn7')).toBeTruthy();
    expect(within(modal).getByText('孟波波')).toBeTruthy();
    expect(within(modal).getByText('角色：财务角色')).toBeTruthy();
  });

  it('deletes the selected permission expression', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByText('同行评审').closest('[role="button"]') as HTMLElement);
    fireEvent.click(screen.getByTitle('删除权限表达式'));

    await waitFor(() => expect(screen.queryByText('\u540c\u884c\u8bc4\u5ba1')).toBeNull());
    expect(
      within(screen.getByTestId('permission-expression-table')).getByText('测试DW'),
    ).toBeTruthy();
  });

  it('blocks saving a permission expression when required fields are missing', async () => {
    render(<PermissionExpressionsView />);
    await within(screen.getByTestId('permission-expression-table')).findByText('\u6d4b\u8bd5DW');

    fireEvent.click(screen.getByTitle('新增权限表达式'));
    fireEvent.change(screen.getByDisplayValue('新建权限表达式'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByTitle('保存权限表达式'));

    const nameInput = document.querySelector(
      '.dictionary-permission-detail__name-input',
    ) as HTMLInputElement;
    expect(nameInput.value).toBe('');
    expect(
      within(screen.getByTestId('permission-expression-table')).queryByText('新建权限表达式'),
    ).toBeNull();
  });
});

describe('DictionaryManagementView', () => {
  it('renders filters, the mock catalog list, and the default details', () => {
    render(<DictionaryManagementView />);

    expect(screen.getByTestId('dictionary-management')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入字典编码')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入字典名称')).toBeTruthy();

    const catalogTable = screen.getByTestId('dictionary-catalog-table');
    expect(within(catalogTable).getByText('加班类别')).toBeTruthy();
    expect(within(catalogTable).getByText('人员状态')).toBeTruthy();

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByText('WORKDAY')).toBeTruthy();
    expect(within(detailTable).getByText('工作日加班')).toBeTruthy();
    expect(within(detailTable).queryByDisplayValue('WORKDAY')).toBeNull();
  });

  it('switches the right summary and details when another dictionary is selected', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    expect(screen.getByText('类别：树形')).toBeTruthy();
    expect(screen.getByText('NEWS_WATER')).toBeTruthy();
  });

  it('filters by dictionary name and reset restores the catalog list', () => {
    render(<DictionaryManagementView />);

    fireEvent.change(screen.getByPlaceholderText('请输入字典名称'), {
      target: { value: '人员状态' },
    });
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    const catalogTable = screen.getByTestId('dictionary-catalog-table');
    expect(within(catalogTable).getByText('人员状态')).toBeTruthy();
    expect(within(catalogTable).queryByText('南京智慧水务CMS')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /重置/ })[0]);

    expect(within(catalogTable).getByText('南京智慧水务CMS')).toBeTruthy();
  });

  it('adds, edits, saves, resets, and deletes a detail row', () => {
    render(<DictionaryManagementView />);

    fireEvent.click(screen.getByRole('button', { name: /新增明细/ }));

    const detailTable = screen.getByTestId('dictionary-detail-table');
    const newNameInput = within(detailTable).getByDisplayValue('新建明细');
    const newRow = newNameInput.closest('.dictionary-detail-table__row') as HTMLElement;

    fireEvent.change(newNameInput, { target: { value: '调休加班' } });
    fireEvent.click(within(newRow).getByTitle('保存明细'));

    const savedNameText = within(detailTable).getByText('调休加班');
    const savedRow = savedNameText.closest('.dictionary-detail-table__row') as HTMLElement;
    fireEvent.click(within(savedRow).getByTitle('编辑明细'));
    const savedNameInput = within(savedRow).getByDisplayValue('调休加班');

    fireEvent.change(savedNameInput, { target: { value: '临时名称' } });
    fireEvent.click(within(savedRow).getByTitle('取消编辑明细'));
    expect(within(detailTable).getByText('调休加班')).toBeTruthy();

    fireEvent.click(within(savedRow).getByTitle('删除明细'));
    expect(within(detailTable).queryByText('调休加班')).toBeNull();
  });

  it('does not render a field header editor in the detail panel', () => {
    render(<DictionaryManagementView />);

    expect(screen.queryByText('字段表头')).toBeNull();
    expect(within(screen.getByTestId('dictionary-detail-table')).getByText('名称')).toBeTruthy();
  });

  it('supports drag sorting detail rows', () => {
    render(<DictionaryManagementView />);

    const sourceRow = getDetailRowByText('HOLIDAY');
    const targetRow = getDetailRowByText('WORKDAY');

    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('HOLIDAY');
    expect(rowTexts[1]).toContain('WORKDAY');
    expect(rowTexts[2]).toContain('WEEKEND');
  });

  it('supports dragging a detail row to the last position', () => {
    render(<DictionaryManagementView />);

    const sourceRow = getDetailRowByText('WEEKEND');
    const targetRow = getDetailRowByText('HOLIDAY');

    dragDetailRow(sourceRow, targetRow, 32);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('WORKDAY');
    expect(rowTexts[1]).toContain('HOLIDAY');
    expect(rowTexts[2]).toContain('WEEKEND');
  });

  it('renders tree details with indentation and blocks deleting a parent detail', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const childText = screen.getByText('NEWS_WATER');
    expect((childText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('NEWS_WATER').style.paddingLeft).toBe('18px');
    expect(getDetailRowOrders()[1]).toBe('2');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    const parentText = within(detailTable).getAllByText('NEWS')[0];
    const parentRow = parentText.closest('.dictionary-detail-table__row') as HTMLElement;
    fireEvent.click(within(parentRow).getByTitle('删除明细'));

    expect(within(detailTable).getAllByText('NEWS').length).toBeGreaterThan(0);
    expect(screen.getByText('NEWS_WATER')).toBeTruthy();
  });

  it('supports same-level drag sorting in tree details', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('NEWS_POLICY');
    const targetRow = getDetailRowByText('NEWS_WATER');

    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('NEWS');
    expect(rowTexts[1]).toContain('NEWS_POLICY');
    expect(rowTexts[2]).toContain('NEWS_WATER');
    expect(rowTexts[3]).toContain('SERVICE');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('supports moving a tree detail under a parent through the center drop zone', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('SERVICE');
    const targetRow = getDetailRowByText('NEWS');

    dragDetailRow(sourceRow, targetRow, 18);

    const serviceText = screen.getByText('SERVICE');
    expect((serviceText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('SERVICE').style.paddingLeft).toBe('18px');
    expect(getDetailRowTexts()[3]).toContain('SERVICE');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('supports moving a tree child back to the root through the lower drop line', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('NEWS_WATER');
    const targetRow = getDetailRowByText('SERVICE');

    dragDetailRow(sourceRow, targetRow, 32);

    const waterText = screen.getByText('NEWS_WATER');
    expect((waterText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('NEWS_WATER').style.paddingLeft).toBe('0px');

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('NEWS');
    expect(rowTexts[1]).toContain('NEWS_POLICY');
    expect(rowTexts[2]).toContain('SERVICE');
    expect(rowTexts[3]).toContain('NEWS_WATER');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('blocks moving a tree parent under its descendant', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const rowTextsBefore = getDetailRowTexts();
    const sourceRow = getDetailRowByText('NEWS');
    const targetRow = getDetailRowByText('NEWS_WATER');

    dragDetailRow(sourceRow, targetRow, 18);

    expect(getDetailRowTexts()).toEqual(rowTextsBefore);
  });

  it('virtualizes 1000 list rows and keeps drag sorting available', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('大数据列表字典');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByText('列表项 0001')).toBeTruthy();
    expect(within(detailTable).queryByText('列表项 1000')).toBeNull();
    expect(getDetailVirtualSpacer().style.height).toBe('36000px');

    const sourceRow = getDetailRowByText('列表项 0003');
    const targetRow = getDetailRowByText('列表项 0001');
    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('列表项 0003');
    expect(rowTexts[1]).toContain('列表项 0001');
    expect(rowTexts[2]).toContain('列表项 0002');

    scrollDetailTableTo(DETAIL_SCROLL_TO_END);
    expect(within(detailTable).getByText('列表项 1000')).toBeTruthy();
  });

  it('virtualizes 1000 tree rows and keeps tree drag sorting available', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('大数据树形字典');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByText('树节点 01')).toBeTruthy();
    expect(within(detailTable).getByText('树节点 01-01')).toBeTruthy();
    expect(within(detailTable).queryByText('树节点 20-49')).toBeNull();
    expect(getDetailVirtualSpacer().style.height).toBe('36000px');

    const sourceRow = getDetailRowByText('树节点 01-02');
    const targetRow = getDetailRowByText('树节点 01-01');
    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('树节点 01');
    expect(rowTexts[1]).toContain('树节点 01-02');
    expect(rowTexts[2]).toContain('树节点 01-01');

    scrollDetailTableTo(DETAIL_SCROLL_TO_END);
    expect(within(detailTable).getByText('树节点 20-49')).toBeTruthy();
  });
});
