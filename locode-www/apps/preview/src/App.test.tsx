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
import type { PageSchema } from '@shenbi/schema';
import type {
  FileContent,
  FileType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import {
  PreviewShellApp,
  buildApplicationsRuntimePageUrl,
  canSchemaNodeAcceptCanvasChildren,
  resolveForcedOpenDialogId,
  resolveCanvasDropPosition,
  selectTitleBarTenantApplications,
  shouldNotifyRendererSave,
  type PreviewShellAppProps,
} from './App';
import { cloneSchema, createInitialScenarioState } from './editor/previewSchemaUtils';
import type { RuntimeProjectListItem } from './project-catalog';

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

const TEST_PROJECT_ID = 'preview-test-project';
const TEST_PAGE_ID = 'user-management.page.json';

function createRuntimeProject(
  overrides: Partial<RuntimeProjectListItem> & Pick<RuntimeProjectListItem, 'vfsProjectId'>,
): RuntimeProjectListItem {
  const { vfsProjectId, ...rest } = overrides;
  return {
    vfsProjectId,
    projectName: rest.projectName ?? rest.displayName ?? vfsProjectId,
    lastOpenedAt: rest.lastOpenedAt ?? 0,
    source: rest.source ?? 'backend',
    syncStatus: rest.syncStatus ?? 'cloud',
    hasLocalRecord: rest.hasLocalRecord ?? false,
    hasBackendRecord: rest.hasBackendRecord ?? true,
    ...rest,
  };
}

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
  const typographyProps = (props: any) => ({
    ...(props.className ? { className: props.className } : {}),
    ...(props.style ? { style: props.style } : {}),
    ...(props['data-shenbi-node-id']
      ? { 'data-shenbi-node-id': props['data-shenbi-node-id'] }
      : {}),
  });
  const Typography = {
    Title: (props: any) => createElement('h1', typographyProps(props), props.children),
    Text: (props: any) => createElement('span', typographyProps(props), props.children),
    Paragraph: (props: any) => createElement('p', typographyProps(props), props.children),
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
  const AntdApp = (props: any) => createElement('div', null, props.children);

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
  (AntdApp as any).useApp = () => ({
    message: messageMock,
    notification: notificationMock,
    modal: Modal,
  });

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
    App: AntdApp,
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

describe('title bar tenant application selection', () => {
  it('filters out applications that are already in recent projects', () => {
    const result = selectTitleBarTenantApplications(
      [
        createRuntimeProject({
          id: 'attendance',
          vfsProjectId: 'attendance',
          applicationId: 'attendance',
          projectName: '考勤管理系统',
          tenantName: '南大先腾',
          hasLocalRecord: true,
          source: 'merged',
          syncStatus: 'normal',
        }),
        createRuntimeProject({
          id: 'crm',
          vfsProjectId: 'crm',
          applicationId: 'crm',
          projectName: '商机管理系统',
          topUnit: 'tenant-1',
          tenantName: '南大先腾',
        }),
      ],
      [
        createRuntimeProject({
          id: 'attendance',
          vfsProjectId: 'attendance',
          applicationId: 'attendance',
          projectName: '考勤管理系统',
          lastOpenedAt: 1,
          hasLocalRecord: true,
          source: 'merged',
          syncStatus: 'normal',
        }),
      ],
    );

    expect(result).toEqual([
      expect.objectContaining({
        id: 'crm',
        applicationId: 'crm',
        name: '商机管理系统',
        tenantName: '南大先腾',
        topUnit: 'tenant-1',
        syncStatus: 'cloud',
      }),
    ]);
  });

  it('uses application identity when filtering recent projects and limits shortcuts', () => {
    const result = selectTitleBarTenantApplications(
      Array.from({ length: 7 }, (_, index) =>
        createRuntimeProject({
          id: `local-id-${index + 1}`,
          vfsProjectId: `vfs-id-${index + 1}`,
          applicationId: `app-${index + 1}`,
          projectName: `租户应用 ${index + 1}`,
        }),
      ),
      [
        createRuntimeProject({
          id: 'different-local-id',
          vfsProjectId: 'different-vfs-id',
          applicationId: 'app-1',
          projectName: '租户应用 1',
          lastOpenedAt: 1,
          hasLocalRecord: true,
          source: 'merged',
          syncStatus: 'normal',
        }),
      ],
    );

    expect(result).toHaveLength(5);
    expect(result.map((item) => item.id)).toEqual(['app-2', 'app-3', 'app-4', 'app-5', 'app-6']);
  });
});

describe('buildApplicationsRuntimePageUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds hash runtime page urls for applications deployment', () => {
    const url = buildApplicationsRuntimePageUrl({
      applicationId: 'app-1',
      pageId: 'page-1',
      token: 'token-1',
      unit: 'unit-1',
    });

    expect(url).toContain(`${window.location.origin}/applications/#/app/app-1/page/page-1?`);
    expect(url).toContain('token=token-1');
    expect(url).toContain('unit=unit-1');
  });

  it('builds direct page urls for mobile runtime pages', () => {
    const url = buildApplicationsRuntimePageUrl({
      applicationId: 'app-1',
      pageId: 'mobile-page',
      token: 'token-1',
      unit: 'unit-1',
      direct: true,
    });

    expect(url).toContain(`${window.location.origin}/applications/page/mobile-page?`);
    expect(url).not.toContain('#/page/mobile-page');
    expect(url).not.toContain('/app/app-1/page/mobile-page');
    expect(url).toContain('token=token-1');
    expect(url).toContain('unit=unit-1');
  });

  it('uses configured Cloud applications base in production builds', () => {
    const url = buildApplicationsRuntimePageUrl(
      {
        applicationId: 'app-1',
        pageId: 'page-1',
        token: 'token-1',
        unit: 'unit-1',
      },
      {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      },
    );

    expect(url).toContain(
      `${window.location.origin}/locode/v2/applications/#/app/app-1/page/page-1?`,
    );
    expect(url).toContain('token=token-1');
    expect(url).toContain('unit=unit-1');
  });
});

describe('resolveForcedOpenDialogId', () => {
  it('ignores non-array dialogs values', () => {
    const schema = {
      id: 'page-1',
      name: 'page',
      body: { id: 'root', component: 'Container' },
      dialogs: { formDialog: { id: 'formDialog' } },
    } as unknown as PageSchema;

    expect(resolveForcedOpenDialogId(schema, [{ id: '__subview_scope__root' }])).toBeUndefined();
  });

  it('returns the dialog that matches the active breadcrumb scope', () => {
    const schema = {
      id: 'page-1',
      name: 'page',
      body: { id: 'root', component: 'Container' },
      dialogs: [{ id: 'formDialog', component: 'Modal', children: [] }],
    } as unknown as PageSchema;

    expect(resolveForcedOpenDialogId(schema, [{ id: '__subview_scope__dialogs.0' }])).toBe(
      'formDialog',
    );
  });
});

describe('shouldNotifyRendererSave', () => {
  it('treats agent and external saves as content refreshes', () => {
    expect(shouldNotifyRendererSave('agent')).toBe(false);
    expect(shouldNotifyRendererSave('external')).toBe(false);
    expect(shouldNotifyRendererSave('manual')).toBe(true);
    expect(shouldNotifyRendererSave('auto')).toBe(true);
    expect(shouldNotifyRendererSave()).toBe(true);
  });
});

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

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/?mode=scenarios');
    window.localStorage.clear();
    clearShellModeFlag();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock as unknown as typeof ResizeObserver);
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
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
    expect(
      screen.getByRole('button', { name: /导入 Figma 示例|Import Figma Sample/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /导出 JSON|Export JSON/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /清除本地数据库/i }).length).toBeGreaterThan(0);
  });

  it('shell 工具栏可以导入 Figma 示例并替换为 PageSchema 页面', async () => {
    await renderAppAndWaitFirstPage();

    fireEvent.click(screen.getByRole('button', { name: /导入 Figma 示例|Import Figma Sample/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /像素级还原|Pixel-perfect/i }));

    await waitFor(() => {
      expect(screen.getByText('运营工作台')).toBeInTheDocument();
    });
    expect(screen.getByText('主数据管理')).toBeInTheDocument();
    expect(screen.getAllByText('运营工作台').some((node) => node.style.position === 'absolute')).toBe(
      true,
    );
    expect(messageMock.success).toHaveBeenCalledWith('已导入 Figma 示例页面');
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
