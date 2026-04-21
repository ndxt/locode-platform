import {
  Children,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useRef,
} from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  FileContent,
  FileType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import { MockAIClient, resetAIClient, setAIClient } from '@shenbi/editor-plugin-ai-chat';
import {
  PreviewShellApp,
  canSchemaNodeAcceptCanvasChildren,
  resolveCanvasDropPosition,
  type PreviewShellAppProps,
} from './App';
import { cloneSchema, createInitialScenarioState } from './editor/previewSchemaUtils';

const modeSwitchLabel = /^(模式切换|Mode switch)$/;
const scenarioSwitchLabel = /^(场景切换|Scenario switch)$/;
const eventsTabLabel = /^(Events|事件)$/;

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const { messageMock, notificationMock } = vi.hoisted(() => ({
  messageMock: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
  },
  notificationMock: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

const fetchMock = vi.hoisted(() => vi.fn());
const AI_INPUT_PLACEHOLDER =
  /输入调试提示词，Enter 发送，Shift\+Enter 换行|Enter debug prompt, Enter to send, Shift\+Enter for new line/i;
const CLEAR_CHAT_BUTTON = /^(清空|Clear)$/;
const PRESET_MENU_BUTTON = /^(常用覆盖场景|Common Scenarios)$/;
const WORKSPACE_OVERVIEW_BUTTON = /^(工作台总览|Workspace Overview)$/;
const HISTORY_BUTTON = /^(历史输入|History)$/;
const AI_ASSISTANT_BUTTON = /^AI Assistant$/;
const WORKSPACE_OVERVIEW_PROMPT =
  '生成一个复杂工作台首页，包含筛选区、指标卡、趋势图、表格列表、右侧详情抽屉和顶部快捷操作，重点覆盖卡片、表格、Tabs、Drawer、Form、按钮和响应式布局组合。';
const WORKSPACE_OVERVIEW_PROMPT_EN =
  'Generate a complex workspace homepage with filter area, KPI cards, trend charts, table list, right detail drawer, and top quick actions. Focus on covering Card, Table, Tabs, Drawer, Form, Button, and responsive layout combinations.';
const WORKSPACE_OVERVIEW_HISTORY_ENTRY =
  /生成一个复杂工作台首页|Generate a complex workspace homepage/i;
const TEST_PROJECT_ID = 'preview-test-project';
const TEST_PAGE_ID = 'user-management.page.json';

interface FormContextValue {
  form: {
    setFieldsValue: (next: Record<string, any>) => void;
    getFieldsValue: () => Record<string, any>;
    validateFields: () => Promise<Record<string, any>>;
    resetFields: (fields?: string[]) => void;
  };
  onValuesChange?: (changed: Record<string, any>, all: Record<string, any>) => void;
}

function normalizeInputValue(eventOrValue: any): any {
  if (eventOrValue?.target) {
    return eventOrValue.target.value;
  }
  return eventOrValue;
}

function createMockFormStore() {
  let store: Record<string, any> = {};
  return {
    setFieldsValue(next: Record<string, any>) {
      store = { ...store, ...(next ?? {}) };
    },
    getFieldsValue() {
      return { ...store };
    },
    getFieldValue(field: string) {
      return store[field];
    },
    setFieldValue(field: string, value: any) {
      store = { ...store, [field]: value };
    },
    async validateFields() {
      if (!store.name || !store.email) {
        throw new Error('validation failed');
      }
      return { ...store };
    },
    resetFields(fields?: string[]) {
      if (!fields || fields.length === 0) {
        store = {};
        return;
      }
      store = { ...store };
      for (const field of fields) {
        delete store[field];
      }
    },
  };
}

vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal<typeof import('antd')>();
  const FormContext = createContext<FormContextValue | null>(null);

  const Button = (props: any) => {
    const {
      children,
      onClick,
      htmlType,
      loading,
      className,
      style,
      'data-shenbi-node-id': nodeId,
    } = props;
    return createElement(
      'button',
      {
        onClick,
        type: htmlType ?? 'button',
        'data-loading': loading ? 'true' : 'false',
        ...(className ? { className } : {}),
        ...(style ? { style } : {}),
        ...(nodeId ? { 'data-shenbi-node-id': nodeId } : {}),
      },
      children,
    );
  };

  const Input = (props: any) => {
    const { placeholder, value, onChange, className, style, 'data-shenbi-node-id': nodeId } = props;
    return createElement('input', {
      placeholder,
      value: value ?? '',
      onChange,
      ...(className ? { className } : {}),
      ...(style ? { style } : {}),
      ...(nodeId ? { 'data-shenbi-node-id': nodeId } : {}),
    });
  };
  (Input as any).Password = Input;

  const Select = (props: any) => {
    const {
      placeholder,
      value,
      onChange,
      options,
      className,
      style,
      'data-shenbi-node-id': nodeId,
    } = props;
    return createElement(
      'select',
      {
        'aria-label': placeholder ?? 'select',
        value: value ?? '',
        onChange: (event: any) => onChange?.(event.target.value),
        ...(className ? { className } : {}),
        ...(style ? { style } : {}),
        ...(nodeId ? { 'data-shenbi-node-id': nodeId } : {}),
      },
      [
        createElement('option', { key: '__placeholder__', value: '' }, placeholder ?? ''),
        ...(options ?? []).map((option: any) =>
          createElement('option', { key: String(option.value), value: option.value }, option.label),
        ),
      ],
    );
  };

  const RangePicker = (props: any) => {
    const { value, onChange, className, style, 'data-shenbi-node-id': nodeId } = props;
    return createElement('input', {
      'aria-label': 'range-picker',
      value: Array.isArray(value) ? value.join(' ~ ') : '',
      onChange: (event: any) => {
        const next = event.target.value ? [event.target.value, event.target.value] : [];
        onChange?.(next, next);
      },
      ...(className ? { className } : {}),
      ...(style ? { style } : {}),
      ...(nodeId ? { 'data-shenbi-node-id': nodeId } : {}),
    });
  };

  const Form = (props: any) => {
    const form = props.form ?? createMockFormStore();
    return createElement(
      FormContext.Provider,
      { value: { form, onValuesChange: props.onValuesChange } },
      createElement('form', null, props.children),
    );
  };
  (Form as any).useForm = () => {
    const formRef = useRef<ReturnType<typeof createMockFormStore> | null>(null);
    if (!formRef.current) {
      formRef.current = createMockFormStore();
    }
    return [formRef.current];
  };

  const FormItem = (props: any) => {
    const ctx = useContext(FormContext);
    const name = props.name as string | undefined;
    let child = props.children;

    if (ctx && name) {
      const bindControl = (element: any) => {
        const currentValues = ctx.form.getFieldsValue();
        const originalOnChange = element.props?.onChange;
        return cloneElement(element, {
          value: currentValues[name] ?? element.props?.value ?? '',
          onChange: (event: any) => {
            const nextValue = normalizeInputValue(event);
            ctx.form.setFieldsValue({ [name]: nextValue });
            const allValues = ctx.form.getFieldsValue();
            ctx.onValuesChange?.({ [name]: nextValue }, allValues);
            originalOnChange?.(event);
          },
        });
      };

      if (isValidElement(child)) {
        child = bindControl(child as any);
      } else if (Array.isArray(child)) {
        child = child.map((item) => (isValidElement(item) ? bindControl(item as any) : item));
      }
    }

    return createElement(
      'div',
      null,
      props.label ? createElement('span', null, props.label) : null,
      child,
    );
  };
  (Form as any).Item = FormItem;

  const Card = (props: any) =>
    createElement(
      'section',
      props['data-shenbi-node-id'] ? { 'data-shenbi-node-id': props['data-shenbi-node-id'] } : null,
      [
        createElement('header', { key: 'title' }, props.title),
        createElement('div', { key: 'body' }, props.children),
      ],
    );

  const Space = (props: any) => createElement('div', null, props.children);
  const Row = (props: any) => createElement('div', null, props.children);
  const Col = (props: any) => createElement('div', null, props.children);
  const Typography = {
    Title: (props: any) => createElement('h1', null, props.children),
    Text: (props: any) => createElement('span', null, props.children),
    Paragraph: (props: any) => createElement('p', null, props.children),
  };

  const Tag = (props: any) =>
    createElement(
      'span',
      { 'data-testid': 'tag', 'data-color': props.color ?? '' },
      props.children,
    );

  const Alert = (props: any) => createElement('div', { role: 'alert' }, props.title ?? '');

  const Checkbox = (props: any) =>
    createElement('label', { style: props.style }, [
      createElement('input', {
        key: 'input',
        type: 'checkbox',
        checked: Boolean(props.checked),
        onChange: (event: any) => props.onChange?.(event),
      }),
      props.children,
    ]);

  const Spin = () => createElement('span', null, 'loading');

  const ConfigProvider = (props: any) => createElement('div', null, props.children);

  const Popconfirm = (props: any) => {
    const childElement = Children.toArray(props.children).find((item) =>
      isValidElement(item),
    ) as any;
    if (!childElement) {
      return null;
    }
    const originalOnClick = childElement.props?.onClick;
    return cloneElement(childElement, {
      onClick: (event: any) => {
        props.onConfirm?.(event);
        originalOnClick?.(event);
      },
    });
  };

  const Modal = (props: any) => {
    if (!props.open) {
      return null;
    }
    return createElement('div', { role: 'dialog' }, [
      createElement('h2', { key: 'title' }, props.title),
      createElement('div', { key: 'content' }, props.children),
      createElement('div', { key: 'footer' }, props.footer),
    ]);
  };
  (Modal as any).confirm = vi.fn();
  (Modal as any).info = vi.fn();
  (Modal as any).success = vi.fn();
  (Modal as any).warning = vi.fn();
  (Modal as any).error = vi.fn();

  const resolveRowKey = (rowKey: any, record: Record<string, any>, index: number) => {
    if (typeof rowKey === 'function') {
      return rowKey(record, index);
    }
    if (typeof rowKey === 'string') {
      return record[rowKey];
    }
    return record.key ?? index;
  };

  const Table = (props: any) => {
    const rows = props.dataSource ?? [];
    const columns = props.columns ?? [];
    const nodeId = props['data-shenbi-node-id'];

    return createElement('div', nodeId ? { 'data-shenbi-node-id': nodeId } : null, [
      ...rows.map((record: Record<string, any>, index: number) =>
        createElement(
          'div',
          { key: resolveRowKey(props.rowKey, record, index) },
          columns.map((col: any, colIndex: number) =>
            createElement(
              'span',
              { key: `${col.key ?? col.dataIndex ?? colIndex}` },
              col.render
                ? col.render(record[col.dataIndex], record, index)
                : String(record[col.dataIndex] ?? ''),
            ),
          ),
        ),
      ),
      createElement(
        'button',
        {
          key: 'change',
          onClick: () =>
            props.onChange?.(
              { current: 2, pageSize: props.pagination?.pageSize ?? 10 },
              {},
              { field: 'name', order: 'ascend' },
              {},
            ),
        },
        '触发表格变化',
      ),
      createElement(
        'button',
        {
          key: 'select',
          onClick: () => {
            const selectedKeys = rows
              .slice(0, 1)
              .map((record: Record<string, any>, i: number) =>
                resolveRowKey(props.rowKey, record, i),
              );
            props.rowSelection?.onChange?.(selectedKeys, rows.slice(0, 1), {});
          },
        },
        '触发行选择',
      ),
    ]);
  };

  return {
    ...actual,
    Button,
    Input,
    Select,
    DatePicker: {
      RangePicker,
    },
    Form,
    Card,
    Space,
    Row,
    Col,
    Typography,
    Table,
    Tag,
    Alert,
    Checkbox,
    Spin,
    ConfigProvider,
    theme: {
      darkAlgorithm: {},
    },
    Popconfirm,
    Modal,
    message: messageMock,
    notification: notificationMock,
  };
});

vi.mock('../../locode-shell/src/locode/useLocodePreviewHost', () => ({
  useLocodePreviewHost: () => ({
    auth: {
      state: {
        status: 'authenticated',
        loginInfo: { topUnit: 'preview-unit' },
        user: {
          userCode: 'preview-user',
          displayName: 'Preview User',
        },
      },
      logout: vi.fn(async () => undefined),
    },
    projectBootstrap: { status: 'ready' },
    previewShellProps: {
      userName: 'Preview User',
      onLogout: vi.fn(),
      onCreateProject: vi.fn(async (config) => config),
      backendApplications: [],
    },
  }),
}));

function cloneTestContent<T extends FileContent>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function cloneNode(node: FSNodeMetadata): FSNodeMetadata {
  return { ...node };
}

function createTestFileNode(
  id: string,
  name: string,
  fileType: FileType,
  content: FileContent,
): FSNodeMetadata {
  const now = Date.now();
  return {
    id,
    name,
    type: 'file',
    fileType,
    parentId: null,
    path: `/${name}`,
    createdAt: now,
    updatedAt: now,
    size: JSON.stringify(content).length,
  };
}

function createPreviewTestVfs(
  initialContent: FileContent = cloneSchema(createInitialScenarioState()['user-management']),
): VirtualFileSystemAdapter {
  const initialNode = createTestFileNode(
    TEST_PAGE_ID,
    '用户管理.page.json',
    'page',
    initialContent,
  );
  const nodes = new Map<string, FSNodeMetadata>([[initialNode.id, initialNode]]);
  const contents = new Map<string, FileContent>([
    [initialNode.id, cloneTestContent(initialContent)],
  ]);

  return {
    async initialize() {
      return undefined;
    },
    async listTree() {
      return [...nodes.values()].map(cloneNode);
    },
    async createFile(_projectId, parentId, name, fileType, content) {
      const node = {
        ...createTestFileNode(`file-${name}-${Date.now()}`, name, fileType, content),
        parentId,
      };
      nodes.set(node.id, node);
      contents.set(node.id, cloneTestContent(content));
      return cloneNode(node);
    },
    async readFile(_projectId, fileId) {
      const content = contents.get(fileId);
      if (!content) {
        throw new Error(`missing file: ${fileId}`);
      }
      return cloneTestContent(content);
    },
    async writeFile(_projectId, fileId, content) {
      contents.set(fileId, cloneTestContent(content));
      const node = nodes.get(fileId);
      if (node) {
        node.updatedAt = Date.now();
        node.size = JSON.stringify(content).length;
      }
    },
    async deleteFile(_projectId, fileId) {
      nodes.delete(fileId);
      contents.delete(fileId);
    },
    async createDirectory(_projectId, parentId, name) {
      const now = Date.now();
      const node: FSNodeMetadata = {
        id: `dir-${name}-${now}`,
        name,
        type: 'directory',
        parentId,
        path: `/${name}`,
        createdAt: now,
        updatedAt: now,
      };
      nodes.set(node.id, node);
      return cloneNode(node);
    },
    async deleteDirectory(_projectId, dirId) {
      nodes.delete(dirId);
    },
    async rename(_projectId, nodeId, newName) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.name = newName;
      node.path = `/${newName}`;
      node.updatedAt = Date.now();
      return cloneNode(node);
    },
    async move(_projectId, nodeId, newParentId) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.parentId = newParentId;
      node.updatedAt = Date.now();
      return cloneNode(node);
    },
    async getNode(_projectId, nodeId) {
      const node = nodes.get(nodeId);
      return node ? cloneNode(node) : undefined;
    },
    async getNodeByPath(_projectId, path) {
      const node = [...nodes.values()].find((item) => item.path === path);
      return node ? cloneNode(node) : undefined;
    },
  };
}

describe('preview/App integration', () => {
  function clearShellModeFlag() {
    delete (window as unknown as Record<string, unknown>).__SHENBI_SHELL_MODE__;
  }

  function renderPreviewShellApp() {
    const previewProps: PreviewShellAppProps = {
      projectId: TEST_PROJECT_ID,
      urlProjectIdOverride: null,
      disableProjectChrome: true,
      vfsAdapter: createPreviewTestVfs(),
      autoOpenFileId: TEST_PAGE_ID,
    };
    return render(<PreviewShellApp {...previewProps} />);
  }

  async function renderAppAndWaitFirstPage() {
    renderPreviewShellApp();
    await waitFor(() => {
      expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
    });
  }

  async function selectNodeInOutline(user: ReturnType<typeof userEvent.setup>, nodeId: string) {
    const node = document.querySelector(`[data-shenbi-node-id="${nodeId}"]`);
    if (!(node instanceof HTMLElement)) {
      throw new Error(`canvas node ${nodeId} is missing`);
    }
    await user.click(node);
  }

  async function selectCardNodeInOutline(user: ReturnType<typeof userEvent.setup>) {
    await selectNodeInOutline(user, 'user-management-card');
    await waitFor(() => {
      expect(screen.getByLabelText('title')).toBeInTheDocument();
    });
  }

  async function openAIChatPanel(user: ReturnType<typeof userEvent.setup>) {
    if (!screen.queryByRole('button', { name: CLEAR_CHAT_BUTTON })) {
      await user.click(screen.getByRole('button', { name: AI_ASSISTANT_BUTTON }));
    }
    await screen.findByRole('button', { name: CLEAR_CHAT_BUTTON });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/?mode=scenarios');
    window.localStorage.clear();
    clearShellModeFlag();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: [
          { id: 'GLM-4.7', name: 'GLM-4.7' },
          { id: 'GLM-4.6', name: 'GLM-4.6' },
        ],
      }),
    } satisfies Partial<Response>);
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('ResizeObserver', ResizeObserverMock as unknown as typeof ResizeObserver);
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    setAIClient(new MockAIClient());
  });

  afterEach(() => {
    resetAIClient();
    vi.unstubAllGlobals();
    clearShellModeFlag();
  });

  it('首屏渲染用户管理并自动拉取用户列表', async () => {
    await renderAppAndWaitFirstPage();
    expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
  });

  it('查询区在设计态正常渲染', async () => {
    await renderAppAndWaitFirstPage();

    expect(screen.getByPlaceholderText('搜索关键词...')).toHaveValue('');
    expect(screen.getByRole('button', { name: '查询' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新增用户' })).toBeInTheDocument();
  });

  it('shell 模式会从 VFS 自动打开用户管理页面', async () => {
    window.history.replaceState(null, '', '/?keyword=User+2&page=1');
    await renderAppAndWaitFirstPage();

    const input = screen.getByPlaceholderText('搜索关键词...') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
  });

  it('编辑器：修改 props 会回写场景并刷新渲染', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await selectCardNodeInOutline(user);

    const titleInput = screen.getByLabelText('title');
    await user.clear(titleInput);
    await user.type(titleInput, '用户管理-测试改名');
    await user.tab();

    await waitFor(() => {
      expect(screen.getByText('用户管理-测试改名')).toBeInTheDocument();
    });
  });

  it('编辑器：shell 模式不再暴露多场景切换', async () => {
    await renderAppAndWaitFirstPage();

    expect(screen.queryByLabelText(modeSwitchLabel)).toBeNull();
    expect(screen.queryByLabelText(scenarioSwitchLabel)).toBeNull();
    expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
  });

  it('shell 工具栏渲染当前文件操作入口', async () => {
    await renderAppAndWaitFirstPage();

    expect(screen.queryByLabelText('Canvas render mode')).toBeNull();
    expect(screen.getByRole('button', { name: /导入 JSON|Import JSON/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /导出 JSON|Export JSON/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /清除本地数据库/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: AI_ASSISTANT_BUTTON })).toBeInTheDocument();
  });

  it('编辑器：Delete 会删除当前选中的节点', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await selectNodeInOutline(user, 'search-create-btn');
    const createButton = screen.getByRole('button', { name: '新增用户' });

    fireEvent.keyDown(createButton, { key: 'Delete' });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '新增用户' })).not.toBeInTheDocument();
    });
  });

  it('AI 面板：面板开关和模型选择可从本地恢复', async () => {
    const user = userEvent.setup();
    const firstRender = renderPreviewShellApp();

    await waitFor(() => {
      expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
    });

    await openAIChatPanel(user);

    await user.selectOptions(screen.getByLabelText('Planner'), 'GLM-4.6');
    await user.selectOptions(screen.getByLabelText('Block'), 'GLM-4.6');

    firstRender.unmount();

    renderPreviewShellApp();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: CLEAR_CHAT_BUTTON })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Planner')).toHaveValue('GLM-4.6');
      expect(screen.getByLabelText('Block')).toHaveValue('GLM-4.6');
    });
  });

  it('AI 面板：常用覆盖场景和历史输入可回填到输入框', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await openAIChatPanel(user);

    const input = await screen.findByPlaceholderText(AI_INPUT_PLACEHOLDER);
    await user.click(screen.getByRole('button', { name: PRESET_MENU_BUTTON }));
    await user.click(screen.getByRole('button', { name: WORKSPACE_OVERVIEW_BUTTON }));
    expect([WORKSPACE_OVERVIEW_PROMPT, WORKSPACE_OVERVIEW_PROMPT_EN]).toContain(
      (input as HTMLTextAreaElement).value,
    );

    await user.type(input, '{enter}');

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: CLEAR_CHAT_BUTTON })).toBeEnabled();
      },
      { timeout: 9000 },
    );

    await user.click(screen.getByRole('button', { name: HISTORY_BUTTON }));
    await user.click(screen.getByRole('button', { name: WORKSPACE_OVERVIEW_HISTORY_ENTRY }));
    await waitFor(() => {
      expect([WORKSPACE_OVERVIEW_PROMPT, WORKSPACE_OVERVIEW_PROMPT_EN]).toContain(
        (input as HTMLTextAreaElement).value,
      );
    });
  }, 12000);

  it('AI 面板：通过 skeleton 热替换并更新画布', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await openAIChatPanel(user);
    const input = await screen.findByPlaceholderText(AI_INPUT_PLACEHOLDER);
    await user.type(input, '生成演示页面{enter}');

    await waitFor(
      () => {
        expect(screen.getByText('页面头部', { selector: 'header' })).toBeInTheDocument();
        expect(screen.getByText('欢迎使用 Plan B 布局生成')).toBeInTheDocument();
        expect(screen.getByText('右侧说明区', { selector: 'header' })).toBeInTheDocument();
      },
      { timeout: 9000 },
    );
  }, 12000);

  it('AI 面板：清空会重置聊天记录', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await openAIChatPanel(user);
    const input = await screen.findByPlaceholderText(AI_INPUT_PLACEHOLDER);
    await user.type(input, '生成演示页面{enter}');

    await waitFor(
      () => {
        expect(screen.getByText('页面头部', { selector: 'header' })).toBeInTheDocument();
        expect(screen.getByText('右侧说明区', { selector: 'header' })).toBeInTheDocument();
      },
      { timeout: 9000 },
    );

    await user.click(screen.getByRole('button', { name: CLEAR_CHAT_BUTTON }));

    await waitFor(() => {
      expect(screen.queryByText('生成完成')).toBeNull();
      expect(screen.queryByText('欢迎使用 Plan B 布局生成')).toBeNull();
    });
  }, 12000);

  it('AI 面板：清空会重置当前画布', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await openAIChatPanel(user);
    const input = await screen.findByPlaceholderText(AI_INPUT_PLACEHOLDER);
    await user.type(input, '生成演示页面{enter}');

    await waitFor(
      () => {
        expect(screen.getByText('页面头部', { selector: 'header' })).toBeInTheDocument();
      },
      { timeout: 9000 },
    );

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: CLEAR_CHAT_BUTTON })).toBeEnabled();
      },
      { timeout: 9000 },
    );

    await user.click(screen.getByRole('button', { name: CLEAR_CHAT_BUTTON }));

    await waitFor(() => {
      expect(screen.queryByText('页面头部', { selector: 'header' })).toBeNull();
      expect(screen.queryByText('欢迎使用 Plan B 布局生成')).toBeNull();
    });
  }, 12000);

  it('编辑器：Events 面板展示事件方法绑定', async () => {
    const user = userEvent.setup();
    await renderAppAndWaitFirstPage();

    await user.click(screen.getByRole('button', { name: '查询' }));
    await user.click(screen.getByText(eventsTabLabel));

    expect(await screen.findByText('fetchUsers()')).toBeInTheDocument();
    expect(screen.getByLabelText('onClick method bind')).toBeInTheDocument();
  });

  it('结构化拖拽：只允许容器节点接受 inside 落点', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'card-1',
          component: 'Card',
          children: [],
        },
        {
          id: 'button-1',
          component: 'Input',
        },
      ],
    };

    expect(canSchemaNodeAcceptCanvasChildren(schema as any, 'card-1')).toBe(true);
    expect(canSchemaNodeAcceptCanvasChildren(schema as any, 'button-1')).toBe(false);
  });

  it('结构化拖拽：叶子节点 inside 落点不会再被静默改写为 after', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'button-1',
          component: 'Input',
        },
      ],
    };

    expect(
      resolveCanvasDropPosition(schema as any, {
        placement: 'inside',
        targetNodeSchemaId: 'button-1',
      }),
    ).toBeUndefined();
  });
});
