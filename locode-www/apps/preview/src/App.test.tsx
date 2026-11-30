import { buildShellPageUrl } from '../../mobile-shell/src/page-url';
import {
  Children,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  StrictMode,
  useContext,
  useRef,
} from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PageSchema } from '@shenbi/schema';
import type {
  FileContent,
  DocType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import {
  App,
  PreviewShellApp,
  buildApplicationsRuntimePageUrl,
  canSchemaNodeAcceptCanvasChildren,
  resolveForcedOpenDialogId,
  resolveCanvasDropPosition,
  hasReachedWorkspaceRevision,
  isProjectHelpRoute,
  readNavigationOutcome,
  resolveLocodeMcpActiveTarget,
  resolveShellEntryWorkbenchMode,
  selectTitleBarTenantApplications,
  shouldRestoreProjectShellTab,
  useLocodeDatabaseWorkspaceContext,
  type PreviewShellAppProps,
} from './App';

import { cloneSchema, createInitialScenarioState } from './editor/previewSchemaUtils';
import type { RuntimeProjectListItem } from './project-catalog';
import type { PluginFileSystemService } from '@shenbi/editor-plugin-api';
import type { LocodeDatabaseResourceApi } from '../../locode-shell/src/locode/database-resources';
import * as locodeAdminCommands from '../../locode-shell/src/locode/admin-command-bindings';
import {
  openLocodeTableDesignDocumentDraft,
  type LocodeDatabaseCommandContext,
} from '../../locode-shell/src/locode/database-resource-host';

const modeSwitchLabel = /^(模式切换|Mode switch)$/;
const scenarioSwitchLabel = /^(场景切换|Scenario switch)$/;
const eventsTabLabel = /^(Events|事件)$/;
const FIGMA_IMPORT_ZIP_BASE64 =
  'UEsDBBQAAAAIAHyv4lxFXULeqAAAAAcBAAARAAAAZmlnbWEtaW1wb3J0Lmpzb259zbEKgzAQBuBXkZsdNDiUbCp2ailI6VI6pElIQjURE21F8u6NbdGty3H/8XPfDJq0HDDk1nIXdYQ+iOAQAzN0aLl2gGdQLBQSnIbzr10SPRIbspu6Je/r/FiFSO7WNIPjhRk0U1oU5rU8CCOJYfrMp2JOAk6TsEuuhAzELvExUKka1nMN+LqSaCMPRpho5NSZfnMvVXk+1X/h9CunaKVRtsko8/7m/RtQSwMEFAAAAAgAfK/iXExbkOdtAAAAgQAAABQAAABhc3NldHMvbWFuaWZlc3QuanNvbiWLzQrCMBCE32WuBluDp7yBd28iEsiSLJq0uKFaSt+9m/Y0883Pgom+wkOBuxh4EaoC91jw5hLgUIZAMLvcGvfOKo6+JoVj3vUve5Ypap45030eSTvOPlKn8emfP1r9OLSPvRok4phq8+tz3QBQSwMEFAAAAAgAfK/iXNu0iQZAAAAARQAAAA4AAABhc3NldHMvMF8yLnN2Z7MpLktXqMjNySu2VcooKSmw0tcvLy/XKzfWyy9K1zcyMDDQB6pQUijPTCnJsFUyMlFSyEjNTM8oAbPtbECydgBQSwECFAAUAAAACAB8r+JcRV1C3qgAAAAHAQAAEQAAAAAAAAAAAAAAAAAAAAAAZmlnbWEtaW1wb3J0Lmpzb25QSwECFAAUAAAACAB8r+JcTFuQ520AAACBAAAAFAAAAAAAAAAAAAAAAADXAAAAYXNzZXRzL21hbmlmZXN0Lmpzb25QSwECFAAUAAAACAB8r+Jc27SJBkAAAABFAAAADgAAAAAAAAAAAAAAAAB2AQAAYXNzZXRzLzBfMi5zdmdQSwUGAAAAAAMAAwC9AAAA4gEAAAAA';

function decodeBase64Zip(value: string): ArrayBuffer {
  const bytes = Uint8Array.from(Buffer.from(value, 'base64'));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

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

describe('database workspace command context', () => {
  afterEach(cleanup);

  function designContent(name: string) {
    return {
      type: 'database-er-module-table-design',
      version: 2,
      format: 'unified',
      resources: [],
      tables: [],
      graph: { id: 'design-file', name, tables: [], tableIds: [], relations: [], groups: [] },
    };
  }

  function services(name: string): LocodeDatabaseCommandContext {
    const filesystem: PluginFileSystemService = {
      queryFileOptions: () => [{ label: 'Design', rawValue: 'design-file' }],
      readFile: vi.fn(async () => designContent(name)),
      createFile: vi.fn(async () => {
        throw new Error('Unexpected file creation');
      }),
      writeFile: vi.fn(async () => {
        throw new Error('Unexpected file write');
      }),
      deleteFile: vi.fn(async () => {
        throw new Error('Unexpected file deletion');
      }),
    };
    return {
      applicationId: 'lifecycle-app',
      topUnit: 'unit',
      userCode: 'admin',
      filesystem,
      isActive: () => true,
      openTab: vi.fn(async () => undefined),
    };
  }

  function pendingApi() {
    let resolve!: () => void;
    const pending = new Promise<[]>((done) => {
      resolve = () => done([]);
    });
    const listResources = vi.fn().mockReturnValueOnce(pending).mockResolvedValue([]);
    return {
      api: { listResources } as unknown as LocodeDatabaseResourceApi,
      listResources,
      resolve,
    };
  }

  it('finishes an old renderer read after Save rebuilds providers in the same workspace', async () => {
    const first = services('before Save');
    const { result, rerender } = renderHook(
      ({ scope, next }) => useLocodeDatabaseWorkspaceContext(scope, next),
      { initialProps: { scope: 'workspace-a', next: first } },
    );
    const boundContext = result.current!;
    const { api, listResources, resolve } = pendingApi();
    const opening = openLocodeTableDesignDocumentDraft(boundContext, api, { docId: 'design-file' });
    await waitFor(() => expect(listResources).toHaveBeenCalledTimes(1));
    const saved = services('after Save');
    rerender({ scope: 'workspace-a', next: saved });
    resolve();
    await expect(opening).resolves.toMatchObject({ fileId: 'design-file' });
    expect(result.current).toBe(boundContext);
    expect(boundContext.isActive?.()).toBe(true);
    expect(saved.openTab).toHaveBeenCalledWith('design-file');
    expect(first.openTab).not.toHaveBeenCalled();
    await expect(
      openLocodeTableDesignDocumentDraft(boundContext, api, { docId: 'design-file' }),
    ).resolves.toMatchObject({ document: { name: 'after Save' } });
    expect(saved.filesystem?.readFile).toHaveBeenCalledWith('design-file');
  });

  it('rejects late results on a real workspace switch and does not reactivate them when switching back', async () => {
    const first = services('workspace A');
    const { result, rerender } = renderHook(
      ({ scope, next }) => useLocodeDatabaseWorkspaceContext(scope, next),
      { initialProps: { scope: 'workspace-a', next: first } },
    );
    const oldContext = result.current!;
    const { api, listResources, resolve } = pendingApi();
    const opening = openLocodeTableDesignDocumentDraft(oldContext, api, { docId: 'design-file' });
    await waitFor(() => expect(listResources).toHaveBeenCalledTimes(1));
    rerender({ scope: 'workspace-b', next: services('workspace B') });
    expect(result.current).not.toBe(oldContext);
    expect(oldContext.isActive?.()).toBe(false);
    resolve();
    await expect(opening).rejects.toThrow('工作区已切换');
    expect(first.openTab).not.toHaveBeenCalled();
    rerender({ scope: 'workspace-a', next: services('workspace A again') });
    expect(result.current?.isActive?.()).toBe(true);
    expect(oldContext.isActive?.()).toBe(false);
    await expect(
      openLocodeTableDesignDocumentDraft(oldContext, api, { docId: 'design-file' }),
    ).rejects.toThrow('工作区已切换');
    await expect(
      openLocodeTableDesignDocumentDraft(result.current!, api, { docId: 'design-file' }),
    ).resolves.toMatchObject({ document: { name: 'workspace A again' } });
  });

  it('retains the current context through StrictMode effect replay and releases it on unmount', async () => {
    const { result, unmount } = renderHook(
      () => useLocodeDatabaseWorkspaceContext('strict-workspace', services('Strict workspace')),
      { wrapper: StrictMode },
    );
    const context = result.current!;
    const api = { listResources: vi.fn(async () => []) } as unknown as LocodeDatabaseResourceApi;
    await expect(
      openLocodeTableDesignDocumentDraft(context, api, { docId: 'design-file' }),
    ).resolves.toMatchObject({ fileId: 'design-file' });
    unmount();
    expect(context.isActive?.()).toBe(false);
    await expect(
      openLocodeTableDesignDocumentDraft(context, api, { docId: 'design-file' }),
    ).rejects.toThrow('工作区已切换');
  });
});

describe('hasReachedWorkspaceRevision', () => {
  it('accepts equal, newer numeric, and newer timestamp revisions', () => {
    expect(hasReachedWorkspaceRevision('42', '42')).toBe(true);
    expect(hasReachedWorkspaceRevision('43', '42')).toBe(true);
    expect(
      hasReachedWorkspaceRevision('2026-08-13T10:00:01.000Z', '2026-08-13T10:00:00.000Z'),
    ).toBe(true);
  });

  it('rejects missing, older, and incomparable revisions', () => {
    expect(hasReachedWorkspaceRevision(undefined, '42')).toBe(false);
    expect(hasReachedWorkspaceRevision('41', '42')).toBe(false);
    expect(hasReachedWorkspaceRevision('opaque-new', 'opaque-old')).toBe(false);
  });
});

describe('readNavigationOutcome', () => {
  it('treats a late dirty-tab guard as a conflict', () => {
    expect(readNavigationOutcome({ opened: false, reason: 'dirty' })).toEqual({
      outcome: 'conflict',
      message: '本地未保存内容已保留',
    });
  });
});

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
  (Form as any).useWatch = (name: string, form: ReturnType<typeof createMockFormStore>) =>
    form?.getFieldValue?.(name);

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
  (notificationMock as any).useNotification = () => [notificationMock, null];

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
  docType: DocType,
  content: FileContent,
): FSNodeMetadata {
  const now = Date.now();
  return {
    id,
    name,
    type: 'file',
    docType,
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
    async createFile(_projectId, parentId, name, docType, content) {
      const node = {
        ...createTestFileNode(`file-${name}-${Date.now()}`, name, docType, content),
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

describe('Locode MCP active target resolution', () => {
  it('binds the current application to the exact backend application and tenant record', () => {
    expect(
      resolveLocodeMcpActiveTarget({
        backendApplications: [
          {
            applicationId: 'Ppyd01tq',
            appName: '企业信息化建设',
            topUnit: 'Trrpl7gb',
            tenantName: '济拓',
            raw: {},
          },
        ],
        tenantOptions: [{ topUnit: 'Trrpl7gb', tenantName: '济拓', raw: {} }],
        hostApplicationId: 'Ppyd01tq',
        runtimeApplicationId: 'Ppyd01tq',
        activeProject: {
          id: 'Ppyd01tq',
          vfsProjectId: 'Ppyd01tq',
          projectName: '本地旧名称',
          applicationId: 'Ppyd01tq',
          topUnit: 'Trrpl7gb',
          lastOpenedAt: 1,
        },
        hostTopUnit: 'Trrpl7gb',
        titleBarTopUnit: 'Trrpl7gb',
      }),
    ).toEqual({
      applicationId: 'Ppyd01tq',
      applicationName: '企业信息化建设',
      topUnit: 'Trrpl7gb',
      tenantName: '济拓',
    });
  });

  it('blocks binding when the backend record is missing or the tenant context conflicts', () => {
    expect(
      resolveLocodeMcpActiveTarget({
        backendApplications: [],
        runtimeApplicationId: 'Ppyd01tq',
      }),
    ).toEqual({
      applicationId: 'Ppyd01tq',
      verificationIssue: 'missing-backend-record',
    });

    expect(
      resolveLocodeMcpActiveTarget({
        backendApplications: [
          {
            applicationId: 'Ppyd01tq',
            appName: '企业信息化建设',
            topUnit: 'Trrpl7gb',
            raw: {},
          },
        ],
        hostApplicationId: 'Ppyd01tq',
        runtimeApplicationId: 'Ppyd01tq',
        hostTopUnit: 'Trrpl7gb',
        titleBarTopUnit: 'wrong-tenant',
      }),
    ).toMatchObject({
      applicationId: 'Ppyd01tq',
      topUnit: 'Trrpl7gb',
      verificationIssue: 'context-conflict',
    });
  });
});

describe('buildApplicationsRuntimePageUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([true, false])('uses /applications/ by default (development: %s)', (isLocalDev) => {
    const url = buildApplicationsRuntimePageUrl(
      { applicationId: 'app-1', pageId: 'page-1', token: 'token-1' },
      { isLocalDev },
    );

    expect(url).toContain(`${window.location.origin}/applications/app-1/page/page-1#`);
    expect(url).toContain('token=token-1');
  });

  it('rejects a missing application ID', () => {
    expect(() => buildApplicationsRuntimePageUrl({ applicationId: ' ', pageId: 'page' })).toThrow(
      'application ID',
    );
  });

  it('adds the explicit draft-preview marker for React Page editor previews', () => {
    const url = buildApplicationsRuntimePageUrl({
      applicationId: 'app-1',
      pageId: 'react-page-1',
      draftPreview: true,
      query: { __locodePreview: 'definition' },
    });

    expect(url).toContain(`${window.location.origin}/applications/app-1/page/react-page-1?`);
    expect(url).toContain('__locodePreview=draft');
  });

  it('uses the same standalone draft URL as the mobile WebView after login handoff', () => {
    const url = new URL(
      buildApplicationsRuntimePageUrl({
        applicationId: 'app-1',
        pageId: 'mobile-page',
        token: 'token-1',
        standalone: true,
        draftPreview: true,
      }),
    );
    expect(url.hash).toBe('#token=token-1');
    url.hash = '';
    const mobile = buildShellPageUrl(
      `${window.location.origin}/applications/`,
      'app-1',
      'mobile-page',
    );
    expect(url.href).toBe(mobile);
    expect(url.pathname + url.search).toBe(
      '/applications/app-1/page/mobile-page?view=standalone&__locodePreview=draft',
    );
  });

  it('keeps authentication out of the query at the configured Cloud base', () => {
    const url = new URL(
      buildApplicationsRuntimePageUrl(
        {
          applicationId: 'app/1',
          pageId: 'mobile page',
          standalone: true,
          draftPreview: true,
          token: 'token +/=',
          issueNo: 42,
          issueTaskId: 'task-1',
          ideOrigin: 'https://ide.example.com',
          query: {
            recordId: 'record/1',
            enabled: false,
            __locodePreview: 'definition',
            token: 'query-token',
            unit: 'wrong-unit',
            applicationId: 'wrong-app',
            view: 'other',
          },
        },
        { isLocalDev: false, applicationsPublicBase: '/locode/v2/applications/' },
      ),
    );

    expect(url.pathname).toBe('/locode/v2/applications/app%2F1/page/mobile%20page');
    expect(Object.fromEntries(new URLSearchParams(url.hash.slice(1)))).toEqual({
      token: 'token +/=',
    });
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: 'standalone',
      sourceIssueNo: '42',
      sourceIssueTaskId: 'task-1',
      sourceIdeOrigin: 'https://ide.example.com',
      recordId: 'record/1',
      enabled: 'false',
      __locodePreview: 'draft',
    });
  });

  it('uses configured Cloud applications base in production builds', () => {
    const url = buildApplicationsRuntimePageUrl(
      {
        applicationId: 'app-1',
        pageId: 'page-1',
        token: 'token-1',
      },
      {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      },
    );

    expect(url).toContain(`${window.location.origin}/locode/v2/applications/app-1/page/page-1#`);
    expect(url).toContain('token=token-1');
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

describe('项目入口工作台恢复策略', () => {
  it('完整 URL 部署前缀下仍能区分项目文档和 IDE', () => {
    vi.stubEnv('BASE_URL', 'https://portal.example/locode2/');
    try {
      expect(isProjectHelpRoute('/locode2/helpdoc')).toBe(true);
      expect(isProjectHelpRoute('/locode2/ide')).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('已由宿主确认的项目入口固定从 IDE 模式启动', () => {
    expect(
      resolveShellEntryWorkbenchMode({
        usesEmbeddedProject: true,
        isExplicitAdminEntry: false,
      }),
    ).toBe('ide');
  });

  it('无项目的管理入口继续从 admin 模式启动', () => {
    expect(
      resolveShellEntryWorkbenchMode({
        usesEmbeddedProject: false,
        isExplicitAdminEntry: true,
      }),
    ).toBe('admin');
    expect(
      resolveShellEntryWorkbenchMode({
        usesEmbeddedProject: false,
        isExplicitAdminEntry: false,
      }),
    ).toBeUndefined();
  });

  it('只过滤项目会话中的 admin 工作台标签', () => {
    expect(
      shouldRestoreProjectShellTab({
        fileId: 'workbench:admin.myApplications',
        fileName: '我的应用',
        kind: 'workbench',
        viewId: 'admin.myApplications',
        isDirty: false,
      }),
    ).toBe(false);
    expect(
      shouldRestoreProjectShellTab({
        fileId: 'workbench:issues.detail:issue-1',
        fileName: 'Issue 详情',
        kind: 'workbench',
        viewId: 'issues.detail',
        instanceId: 'issue-1',
        isDirty: false,
      }),
    ).toBe(true);
    expect(
      shouldRestoreProjectShellTab({
        fileId: 'page-1',
        fileName: '首页',
        filePath: '/pages/home.page.json',
        docType: 'page',
        kind: 'file',
        isDirty: false,
      }),
    ).toBe(true);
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
    window.localStorage?.clear();
    clearShellModeFlag();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock as unknown as typeof ResizeObserver);
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:figma-asset'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    // Unmount while browser APIs still exist; pending effects may use them during cleanup.
    cleanup();
    vi.unstubAllGlobals();
    clearShellModeFlag();
  });

  it('裸 /ide 即使没有可选租户也直接呈现应用选择页', async () => {
    window.history.replaceState(null, '', '/ide');
    render(<App />);
    expect(await screen.findByRole('main', { name: '打开应用' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe('/ide');
  });

  it('首屏渲染用户管理并自动拉取用户列表', async () => {
    await renderAppAndWaitFirstPage();
    expect(screen.getByText('用户管理', { selector: 'header' })).toBeInTheDocument();
  });

  it('浏览器标题使用应用名称，并在宿主更新名称时刷新', async () => {
    const props: PreviewShellAppProps = {
      projectId: TEST_PROJECT_ID,
      urlProjectIdOverride: null,
      disableProjectChrome: true,
      title: '客户管理',
      tenantName: '当前租户',
      vfsAdapter: createPreviewTestVfs(),
    };
    const { rerender } = render(<PreviewShellApp {...props} />);
    await waitFor(() => expect(document.title).toBe('客户管理 - 乐扣智能平台'));

    rerender(<PreviewShellApp {...props} title="客户服务" />);
    await waitFor(() => expect(document.title).toBe('客户服务 - 乐扣智能平台'));
  });

  it('浏览器管理页标题随当前租户切换，不继承应用名称', async () => {
    const props: PreviewShellAppProps = {
      urlProjectIdOverride: null,
      disableProjectChrome: true,
      title: '上次打开的应用',
      tenantName: '原租户',
      selectedTopUnit: 'tenant-1',
      tenantOptions: [
        { topUnit: 'tenant-1', tenantName: '第一租户', raw: {} },
        { topUnit: 'tenant-2', tenantName: '第二租户', raw: {} },
      ],
      vfsAdapter: createPreviewTestVfs(),
    };
    const { rerender } = render(<PreviewShellApp {...props} />);
    await waitFor(() => expect(document.title).toBe('第一租户 - 乐扣智能平台'));

    rerender(<PreviewShellApp {...props} selectedTopUnit="tenant-2" />);
    await waitFor(() => expect(document.title).toBe('第二租户 - 乐扣智能平台'));
  });

  it('浏览器标题在名称尚未加载时保留平台名称', async () => {
    render(
      <PreviewShellApp
        urlProjectIdOverride={null}
        disableProjectChrome
        vfsAdapter={createPreviewTestVfs()}
      />,
    );
    await waitFor(() => expect(document.title).toBe('乐扣智能平台'));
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
    expect(
      screen.queryByRole('button', { name: /导入 JSON|Import JSON/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /导入 Figma|Import Figma/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /导出 JSON|Export JSON/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /同步 Manifest|Sync Manifest/i }));
    expect(screen.getAllByRole('button', { name: /清除本地数据库/i }).length).toBeGreaterThan(0);
  });

  it('按当前项目 id 打开项目文档', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    renderPreviewShellApp();

    fireEvent.click(await screen.findByRole('button', { name: /Project Documents|项目文档/ }));

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining(`/helpdoc?id=${TEST_PROJECT_ID}`),
      '_blank',
      'noopener,noreferrer',
    );
    openSpy.mockRestore();
  });

  it('未打开文件时也能预览当前应用草稿，并提供租户工作台入口', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(
      <PreviewShellApp
        projectId={TEST_PROJECT_ID}
        urlProjectIdOverride={null}
        disableProjectChrome
        tenantName="当前租户"
        topUnit="selected-tenant"
        locodeDatabaseHost={{ applicationId: 'backend-app', topUnit: 'tenant-1' }}
        vfsAdapter={createPreviewTestVfs()}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: '预览应用' }));
    const [url, target] = openSpy.mock.calls.at(-1)!;
    expect(target).toBe('_blank');
    expect(String(url)).toContain('/applications/backend-app/app?');
    expect(String(url)).toContain('__locodePreview=draft');
    expect(String(url)).not.toContain('unit=');
    expect(String(url)).not.toContain('selected-tenant');
    expect(String(url)).not.toContain('/page/');
    expect(screen.getByRole('button', { name: '返回租户工作台' })).toHaveTextContent('当前租户');
    expect(messageMock.warning).toHaveBeenCalledWith('浏览器阻止了新窗口，请允许弹出窗口后重试');
    openSpy.mockRestore();
  });

  it('本地项目没有应用身份时不显示应用预览入口', async () => {
    await renderAppAndWaitFirstPage();
    expect(screen.queryByRole('button', { name: '预览应用' })).toBeNull();
    expect(screen.queryByRole('button', { name: '返回租户工作台' })).toBeNull();
  });

  it('项目文档仅按应用 ID 定位所属租户', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <PreviewShellApp
        projectId={TEST_PROJECT_ID}
        topUnit="tenant-1"
        urlProjectIdOverride={null}
        disableProjectChrome={true}
        vfsAdapter={createPreviewTestVfs()}
        autoOpenFileId={TEST_PAGE_ID}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Project Documents|项目文档/ }));

    expect(openSpy).toHaveBeenCalledWith(
      `${window.location.origin}/helpdoc?id=${TEST_PROJECT_ID}`,
      '_blank',
      'noopener,noreferrer',
    );
    openSpy.mockRestore();
  });

  it('shell 工具栏的 Figma 弹窗可以打开导出包输入框', async () => {
    localStorage.setItem('shenbi:preview:figma-token', 'obsolete-test-token');
    await renderAppAndWaitFirstPage();
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
    const token = screen.getByPlaceholderText(/Figma Personal Access Token/i);
    expect(localStorage.getItem('shenbi:preview:figma-token')).toBeNull();
    expect(token).toHaveValue('');
    fireEvent.change(token, { target: { value: 'cancelled-test-token' } });
    const dialog = token.closest<HTMLElement>('[role="dialog"]')!;
    fireEvent.click(within(dialog).getByRole('button', { name: /取消|Cancel/i }));
    fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
    expect(screen.getByPlaceholderText(/Figma Personal Access Token/i)).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: /从导出包导入|Import export package/i }));

    expect(document.querySelector('input[accept=".figma-import.zip,.zip,.json"]')).not.toBeNull();
    expect(clickSpy).toHaveBeenCalled();
  });

  it('shell 工具栏可以通过 Figma 链接和 PAT 直连导入节点资产', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api.figma.com/v1/files/figmaFile123/nodes')) {
        expect(init?.headers).toMatchObject({ 'X-Figma-Token': 'figd_pat_123' });
        return new Response(
          JSON.stringify({
            name: 'Figma URL import',
            nodes: {
              '12:34': {
                document: {
                  id: '12:34',
                  name: 'Imported frame',
                  type: 'FRAME',
                  absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 80 },
                  children: [
                    {
                      id: '12:35',
                      name: 'Logo mark',
                      type: 'VECTOR',
                      absoluteBoundingBox: { x: 10, y: 12, width: 24, height: 24 },
                    },
                  ],
                },
              },
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('https://api.figma.com/v1/images/figmaFile123')) {
        expect(init?.headers).toMatchObject({ 'X-Figma-Token': 'figd_pat_123' });
        return new Response(
          JSON.stringify({
            images: {
              '12:35': 'https://figma-assets.test/logo.svg',
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === 'https://figma-assets.test/logo.svg') {
        return new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
          headers: { 'Content-Type': 'image/svg+xml' },
        });
      }
      if (url.startsWith('/api/agent/model/options')) {
        return new Response(JSON.stringify({ models: [] }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderAppAndWaitFirstPage();

    fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/www\.figma\.com\/design/i), {
      target: {
        value: 'https://www.figma.com/design/figmaFile123/Test?node-id=12-34',
      },
    });
    fireEvent.change(screen.getByPlaceholderText(/Figma Personal Access Token/i), {
      target: { value: 'figd_pat_123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^导入$/ }));

    await waitFor(() => {
      expect(screen.getByAltText('Logo mark')).toBeInTheDocument();
    });
    expect((screen.getByAltText('Logo mark') as HTMLImageElement).getAttribute('src')).toBe(
      'blob:figma-asset',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/files/figmaFile123/nodes'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Figma-Token': 'figd_pat_123' }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/images/figmaFile123'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Figma-Token': 'figd_pat_123' }),
      }),
    );
    expect(messageMock.success).toHaveBeenCalledWith('已导入 Figma 页面');
    fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
    expect(screen.getByPlaceholderText(/Figma Personal Access Token/i)).toHaveValue('');
    expect(localStorage.getItem('shenbi:preview:figma-token')).toBeNull();
  });

  it('shell 工具栏可以导入 Figma zip 包并使用导出的图片资产', async () => {
    await renderAppAndWaitFirstPage();

    fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
    fireEvent.click(screen.getByRole('button', { name: /从导出包导入|Import export package/i }));

    const figmaInput = document.querySelector(
      'input[accept=".figma-import.zip,.zip,.json"]',
    ) as HTMLInputElement | null;
    expect(figmaInput).not.toBeNull();
    const file = new File([decodeBase64Zip(FIGMA_IMPORT_ZIP_BASE64)], 'figma.figma-import.zip', {
      type: 'application/zip',
    });
    fireEvent.change(figmaInput!, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByAltText('Logo vector')).toBeInTheDocument();
    });
    const image = screen.getByAltText('Logo vector') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('blob:figma-asset');
    expect(messageMock.success).toHaveBeenCalledWith('已导入 Figma 页面');
  });

  it('Figma 现有资产上传使用 static 并保存返回 path 对应的持久 browse URL', async () => {
    const filePath = 'static/figma-import/返回改名.svg';
    const browseUrl =
      '/apis/locode/file/browse/preview-test-project/static/figma-import/returned.svg';
    const upload = vi.fn(async () => ({
      fileId: 'file-1',
      path: filePath,
      previewUrl: 'blob:temporary-upload-result',
    }));
    const browse = vi.fn(async () => browseUrl);
    const commandBindingsSpy = vi.spyOn(locodeAdminCommands, 'createLocodeAdminCommandBindings');
    commandBindingsSpy.mockReturnValue({
      'locode.projectFiles.upload': upload,
      'locode.projectFiles.browseUrl': browse,
    });
    try {
      await renderAppAndWaitFirstPage();
      fireEvent.click(screen.getByRole('button', { name: /导入 Figma|Import Figma/i }));
      fireEvent.click(screen.getByRole('button', { name: /从导出包导入|Import export package/i }));
      const input = document.querySelector('input[accept=".figma-import.zip,.zip,.json"]');
      const file = new File([decodeBase64Zip(FIGMA_IMPORT_ZIP_BASE64)], 'figma.figma-import.zip', {
        type: 'application/zip',
      });
      fireEvent.change(input!, { target: { files: [file] } });
      await waitFor(() => {
        expect(screen.getByAltText('Logo vector')).toHaveAttribute('src', browseUrl);
      });
      expect(upload).toHaveBeenCalledWith(
        expect.objectContaining({
          folderPath: 'static/figma-import',
          applicationId: TEST_PROJECT_ID,
          libraryId: TEST_PROJECT_ID,
        }),
      );
      expect(browse).toHaveBeenCalledExactlyOnceWith({ filePath });
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    } finally {
      commandBindingsSpy.mockRestore();
    }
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
