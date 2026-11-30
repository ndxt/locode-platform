import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloneElement, createElement, isValidElement, lazy } from 'react';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { CompiledNode } from '../types/contracts';
import { expr, renderWithContext } from '../test-utils';
import { createMockRuntime } from '../__mocks__/runtime';
import { createMockResolver } from '../__mocks__/resolver';
import { Container } from './builtins/container';
import { NodeRenderer, ShenbiContext } from './node-renderer';

describe('NodeRenderer', () => {
  it('renders schema titles in dynamic grouped columns without mutating source columns', () => {
    const title = { component: 'Tooltip', props: { title: '完整业务名称' }, children: '业务…' };
    const childTitle = createElement('span', null, '收件');
    const columns = [{ key: 'group', title, children: [{ key: 'count', title: childTitle }] }];
    const TableLike = ({ columns: rendered }: any) =>
      createElement('div', null, rendered[0].title, rendered[0].children[0].title);
    const TooltipLike = ({ title, children }: any) =>
      createElement('span', { 'data-testid': 'header-tooltip', 'data-tooltip': title }, children);
    const node: CompiledNode = {
      Component: TableLike,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: { columns: expr('state.columns', (ctx) => ctx.state.columns) },
      allDeps: ['state.columns'],
    };
    render(
      createElement(
        ShenbiContext,
        {
          value: {
            runtime: createMockRuntime({ columns }),
            resolver: createMockResolver({ Tooltip: TooltipLike }),
            mode: 'runtime',
          },
        },
        createElement(NodeRenderer, { node }),
      ),
    );
    expect(screen.getByTestId('header-tooltip').textContent).toBe('业务…');
    expect(screen.getByTestId('header-tooltip').getAttribute('data-tooltip')).toBe('完整业务名称');
    expect(screen.getByText('收件')).toBeTruthy();
    expect(columns[0]!.title).toBe(title);
    expect(columns[0]!.children[0]!.title).toBe(childTitle);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['id', (record: { id: number }) => record.id])(
    'Table rowKey %s preserves cell input when preceding rows are removed',
    async (rowKey) => {
      const TableLike = ({ dataSource, columns }: any) =>
        createElement(
          'div',
          {},
          dataSource.map((record: any, index: number) =>
            createElement('div', { key: record.id }, columns[0].render(null, record, index)),
          ),
        );
      const node: CompiledNode = {
        Component: TableLike,
        componentType: 'Table',
        staticProps: { rowKey },
        dynamicProps: { dataSource: expr('state.rows', (ctx) => ctx.state.rows) },
        allDeps: ['state.rows'],
        compiledColumns: [
          {
            config: { key: 'value' },
            compiledRender: {
              Component: 'input',
              componentType: 'Input',
              staticProps: { defaultValue: '' },
              dynamicProps: { 'data-testid': expr('record.id', (ctx) => `cell-${ctx.record.id}`) },
              allDeps: [],
            },
          },
        ],
      };
      const resolver = createMockResolver();
      const view = (ids: number[]) =>
        createElement(
          ShenbiContext,
          {
            value: {
              runtime: createMockRuntime({ rows: ids.map((id) => ({ id })) }),
              resolver,
              mode: 'runtime',
            },
          },
          createElement(NodeRenderer, { node }),
        );
      const { rerender } = render(view([0, 1, 2]));
      await userEvent.type(screen.getByTestId('cell-2'), 'retained');
      rerender(view([0, 2]));
      expect(screen.getByTestId('cell-2')).toHaveProperty('value', 'retained');
      rerender(view([0, 2, 3]));
      expect(screen.getByTestId('cell-2')).toHaveProperty('value', 'retained');
      expect(screen.getByTestId('cell-3')).toHaveProperty('value', '');
    },
  );

  it('静态渲染: Button 文本 props + children 正确渲染', () => {
    const node: CompiledNode = {
      id: 'btn_1',
      Component: 'button',
      componentType: 'Button',
      staticProps: { type: 'button' },
      dynamicProps: {},
      childrenFn: expr('Submit', () => 'Submit'),
      allDeps: [],
    };
    renderWithContext(node);
    const button = screen.getByText('Submit');
    expect(button).toBeTruthy();
    expect(button.getAttribute('data-shenbi-node-id')).toBe('btn_1');
  });

  it('children 表达式返回普通对象时会安全渲染为文本', () => {
    const node: CompiledNode = {
      id: 'text_object',
      Component: 'span',
      componentType: 'Typography.Text',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('{{state.value}}', (ctx) => ctx.state.value),
      allDeps: ['state.value'],
    };

    renderWithContext(node, { value: {} });

    expect(screen.getByText('{}')).toBeTruthy();
  });

  it('Container 会透传编辑器选择所需的 data 属性', () => {
    const node: CompiledNode = {
      id: 'container_1',
      Component: Container,
      componentType: 'Container',
      staticProps: { 'data-testid': 'container' },
      dynamicProps: {},
      childrenFn: expr('Content', () => 'Content'),
      allDeps: [],
    };

    renderWithContext(node);

    const container = screen.getByTestId('container');
    expect(container.getAttribute('data-shenbi-node-id')).toBe('container_1');
    expect(container.getAttribute('data-shenbi-component-type')).toBe('Container');
  });

  it('局部 lazy 组件挂起时不清空兄弟节点', () => {
    const LazyNever = lazy(() => new Promise<{ default: any }>(() => {}));
    const node: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      allDeps: [],
      compiledChildren: [
        {
          Component: 'span',
          componentType: 'Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('ready', () => 'ready'),
          allDeps: [],
        },
        {
          Component: LazyNever,
          componentType: 'LazyBox',
          staticProps: {},
          dynamicProps: {},
          allDeps: [],
        },
      ],
    };

    renderWithContext(node);

    expect(screen.getByText('ready')).toBeTruthy();
  });

  it('动态 props: 表达式 prop 正确求值', () => {
    const node: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {
        disabled: expr('{{state.loading}}', (ctx) => ctx.state.loading),
      },
      childrenFn: expr('Go', () => 'Go'),
      allDeps: ['state.loading'],
    };
    renderWithContext(node, { loading: true });
    expect(screen.getByText('Go')).toHaveProperty('disabled', true);
  });

  it('函数型 prop 中的 action chain 会返回执行 Promise', async () => {
    const renderedProps: any[] = [];
    const Probe = (props: any) => {
      renderedProps[0] = props;
      return createElement('div', { 'data-testid': 'probe' });
    };

    const chain = [{ type: 'setState' as const, key: 'loaded', value: true }];
    const node: CompiledNode = {
      Component: Probe,
      componentType: 'InfiniteScroll',
      staticProps: {
        loadMore: chain,
      },
      dynamicProps: {},
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);

    expect(typeof renderedProps[0].loadMore).toBe('function');
    const result = renderedProps[0].loadMore();
    expect(result).toBeInstanceOf(Promise);

    await act(async () => {
      await result;
    });
    expect(runtime.__executedActions).toEqual([{ actions: chain }]);
  });

  it('Form.Item 单个表单控件子节点会收到注入 props', () => {
    const FormLike = ({ children }: { children?: any }) =>
      createElement('div', { 'data-testid': 'form-like' }, children);
    (FormLike as any).useForm = () => [
      {
        setFieldsValue: vi.fn(),
      },
    ];

    const FormItemLike = ({ children, name }: { children?: any; name?: string }) => {
      if (!isValidElement(children)) {
        return createElement('div', { 'data-testid': 'form-item-kind' }, 'not-element');
      }
      return createElement(
        'div',
        { 'data-testid': 'form-item-kind' },
        'element',
        cloneElement(children as any, { value: `field:${name}` }),
      );
    };
    const InputLike = ({ value }: { value?: string }) =>
      createElement('input', { 'data-testid': 'form-input', readOnly: true, value: value ?? '' });

    const node: CompiledNode = {
      Component: FormLike,
      componentType: 'Form',
      staticProps: {},
      dynamicProps: {},
      compiledChildren: [
        {
          Component: FormItemLike,
          componentType: 'Form.Item',
          staticProps: { name: 'userCode' },
          dynamicProps: {},
          compiledChildren: [
            {
              Component: InputLike,
              componentType: 'Input',
              staticProps: {},
              dynamicProps: {},
              allDeps: [],
            },
          ],
          allDeps: [],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('form-item-kind').textContent).toContain('element');
    expect(screen.getByTestId('form-input')).toHaveProperty('value', 'field:userCode');
  });

  it('if=false: 不渲染', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      ifFn: expr('false', () => false),
      childrenFn: expr('hidden', () => 'hidden'),
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.queryByText('hidden')).toBeNull();
  });

  it('if=true: 正常渲染', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      ifFn: expr('true', () => true),
      childrenFn: expr('visible', () => 'visible'),
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByText('visible')).toBeTruthy();
  });

  it('show=false: display:none 但 DOM 存在', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      showFn: expr('false', () => false),
      childrenFn: expr('ghost', () => 'ghost'),
      allDeps: [],
    };
    renderWithContext(node);
    const el = screen.getByText('ghost');
    expect(el.style.display).toBe('none');
  });

  it('Card bordered 兼容转换为 variant，避免透传废弃属性', () => {
    const CardComp = ({ variant, bordered }: any) =>
      createElement(
        'div',
        {
          'data-testid': 'card',
          'data-variant': variant,
          'data-bordered': bordered === undefined ? 'missing' : String(bordered),
        },
        'card',
      );
    const node: CompiledNode = {
      Component: CardComp,
      componentType: 'Card',
      staticProps: { bordered: false },
      dynamicProps: {},
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('card').getAttribute('data-variant')).toBe('borderless');
    expect(screen.getByTestId('card').getAttribute('data-bordered')).toBe('missing');
  });

  it('Space direction 兼容转换为 orientation，避免透传废弃属性', () => {
    const SpaceComp = ({ orientation, direction }: any) =>
      createElement(
        'div',
        {
          'data-testid': 'space',
          'data-orientation': orientation,
          'data-direction': direction === undefined ? 'missing' : String(direction),
        },
        'space',
      );
    const node: CompiledNode = {
      Component: SpaceComp,
      componentType: 'Space',
      staticProps: { direction: 'vertical' },
      dynamicProps: {},
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('space').getAttribute('data-orientation')).toBe('vertical');
    expect(screen.getByTestId('space').getAttribute('data-direction')).toBe('missing');
  });

  it('Table 百分比纵向滚动自动补齐全高运行时样式', () => {
    const TableComp = ({ className, style, scroll }: any) =>
      createElement(
        'div',
        {
          'data-testid': 'table',
          'data-scroll-y': scroll?.y,
          className,
          style,
        },
        'table',
      );
    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {
        scroll: { x: 'max-content', y: 'calc(100% - 56px)' },
      },
      dynamicProps: {},
      allDeps: [],
    };

    renderWithContext(node);

    const table = screen.getByTestId('table');
    expect(table.className).toContain('shenbi-runtime-table-fill');
    expect(table.style.height).toBe('100%');
    expect(table.style.flex).toBe('1 1 0%');
    expect(table.style.display).toBe('flex');
    expect(table.style.flexDirection).toBe('column');
    expect(table.style.overflow).toBe('hidden');
    expect(table.getAttribute('data-scroll-y')).toBe('calc(100% - 56px)');
  });

  it('设计态 Form.Item 不改写 label 展示 name 标识', () => {
    const FormItemComp = ({ label, children, ...rest }: any) =>
      createElement('div', { ...rest, 'data-testid': 'form-item' }, label, children);
    const node: CompiledNode = {
      id: 'field-user-name',
      Component: FormItemComp,
      componentType: 'Form.Item',
      staticProps: { label: '用户名', name: 'userName' },
      dynamicProps: {},
      childrenFn: expr('input', () => 'input'),
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    expect(screen.getByTestId('form-item').textContent).toContain('用户名');
    expect(screen.getByTestId('form-item').getAttribute('data-shenbi-binding-name')).toBe(
      'userName',
    );
    expect(screen.queryByTestId('form-item-name-badge')).toBeNull();
  });

  it('运行态 Form.Item 不显示设计态字段绑定标识', () => {
    const FormItemComp = ({ label, children, ...rest }: any) =>
      createElement('div', { ...rest, 'data-testid': 'form-item' }, label, children);
    const node: CompiledNode = {
      id: 'field-user-name',
      Component: FormItemComp,
      componentType: 'Form.Item',
      staticProps: { label: '用户名', name: 'userName' },
      dynamicProps: {},
      childrenFn: expr('input', () => 'input'),
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('form-item').textContent).toContain('用户名');
    expect(screen.getByTestId('form-item').getAttribute('data-shenbi-binding-name')).toBeNull();
    expect(screen.queryByTestId('form-item-name-badge')).toBeNull();
  });

  it('Form.Item: required 简写自动转换为 AntD rules', () => {
    const FormItemComp = ({ rules, required, name, children }: any) =>
      createElement(
        'div',
        {
          'data-testid': 'form-item',
          'data-name': name,
          'data-required': String(required),
          'data-rules': JSON.stringify(rules),
        },
        children,
      );
    const node: CompiledNode = {
      id: 'field-user-name',
      Component: FormItemComp,
      componentType: 'Form.Item',
      staticProps: { label: '用户名', name: 'userName', required: true },
      dynamicProps: {},
      childrenFn: expr('input', () => 'input'),
      allDeps: [],
    };

    renderWithContext(node);

    const formItem = screen.getByTestId('form-item');
    expect(formItem.getAttribute('data-name')).toBe('userName');
    expect(formItem.getAttribute('data-required')).toBe('true');
    expect(formItem.getAttribute('data-rules')).toBe(JSON.stringify([{ required: true }]));
  });

  it('Form.Item: 已有 rules 时不覆盖 required 校验规则', () => {
    const rules = [{ required: true, message: '请输入用户名' }];
    const FormItemComp = ({ rules: receivedRules, children }: any) =>
      createElement(
        'div',
        {
          'data-testid': 'form-item',
          'data-rules': JSON.stringify(receivedRules),
        },
        children,
      );
    const node: CompiledNode = {
      id: 'field-user-name',
      Component: FormItemComp,
      componentType: 'Form.Item',
      staticProps: { label: '用户名', name: 'userName', required: true, rules },
      dynamicProps: {},
      childrenFn: expr('input', () => 'input'),
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('form-item').getAttribute('data-rules')).toBe(JSON.stringify(rules));
  });

  it('Form.Item: 合并 pattern 必填校验而不修改原规则', () => {
    const rule = Object.freeze({ pattern: '^[a-z]+$', message: '请输入字母' });
    const rules = Object.freeze([rule]);
    const received: any[] = [];
    const FormItemComp = (props: any) => {
      received.push(props.rules);
      return null;
    };
    const staticProps = Object.freeze({ name: 'name', required: true, rules });
    const node: CompiledNode = {
      Component: FormItemComp,
      componentType: 'Form.Item',
      staticProps,
      dynamicProps: {},
      allDeps: [],
    };
    renderWithContext(node);
    expect(received.at(-1)).toEqual([{ required: true }, rule]);
    expect(received.at(-1)[1]).toBe(rule);
    expect(staticProps.rules).toBe(rules);
    expect(rules).toEqual([rule]);
  });

  it.each([
    ['显式 required: false', { name: 'name', required: true, rules: [{ required: false }] }],
    ['规则函数', { name: 'name', required: true, rules: [() => ({ required: false })] }],
    ['required: false', { name: 'name', required: false, rules: [] }],
    ['未命名项', { required: true, rules: [] }],
  ])('Form.Item: 保留%s的规则', (_, staticProps) => {
    const received: any[] = [];
    const node: CompiledNode = {
      Component: (props: any) => {
        received.push(props.rules);
        return null;
      },
      componentType: 'Form.Item',
      staticProps,
      dynamicProps: {},
      allDeps: [],
    };
    renderWithContext(node);
    expect(received.at(-1)).toBe(staticProps.rules);
  });

  it('Form.Item: 依据已求值的动态 required 和 rules 合并必填校验', () => {
    const rules = [{ pattern: '^[a-z]+$' }];
    const runtime = createMockRuntime({ required: false, rules });
    const received: any[] = [];
    const resolver = createMockResolver();
    const node: CompiledNode = {
      Component: (props: any) => {
        received.push(props.rules);
        return null;
      },
      componentType: 'Form.Item',
      staticProps: { name: 'name', required: false },
      dynamicProps: {
        required: expr('state.required', (ctx) => ctx.state.required),
        rules: expr('state.rules', (ctx) => ctx.state.rules),
      },
      allDeps: ['state.required', 'state.rules'],
    };
    const field = () =>
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'runtime' as const } },
        createElement(NodeRenderer, { node }),
      );
    const view = render(field());
    expect(received.at(-1)).toBe(rules);
    runtime.state.required = true;
    view.rerender(field());
    expect(received.at(-1)).toEqual([{ required: true }, ...rules]);
    expect(rules).toEqual([{ pattern: '^[a-z]+$' }]);
  });

  it('loop: 3 个数据项 → 3 个节点', () => {
    const node: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      loop: {
        dataFn: expr('{{state.items}}', (ctx) => ctx.state.items),
        itemKey: 'item',
        indexKey: 'index',
        keyFn: expr('{{index}}', (ctx) => ctx.index),
        body: {
          Component: 'span',
          componentType: 'Tag',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{item.name}}', (ctx) => ctx.item?.name),
          allDeps: [],
        },
      },
      allDeps: ['state.items'],
    };
    renderWithContext(node, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    });
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByText('B')).toBeTruthy();
    expect(screen.getByText('C')).toBeTruthy();
  });

  it('loop + if: 循环内条件过滤', () => {
    const node: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      loop: {
        dataFn: expr('{{state.items}}', (ctx) => ctx.state.items),
        itemKey: 'item',
        indexKey: 'index',
        keyFn: expr('{{index}}', (ctx) => ctx.index),
        body: {
          Component: 'span',
          componentType: 'Tag',
          staticProps: {},
          dynamicProps: {},
          ifFn: expr('{{item.visible}}', (ctx) => ctx.item?.visible),
          childrenFn: expr('{{item.name}}', (ctx) => ctx.item?.name),
          allDeps: [],
        },
      },
      allDeps: [],
    };
    renderWithContext(node, {
      items: [
        { name: 'Show', visible: true },
        { name: 'Hide', visible: false },
      ],
    });
    expect(screen.getByText('Show')).toBeTruthy();
    expect(screen.queryByText('Hide')).toBeNull();
  });

  it('slots: Card title/extra 渲染到正确位置', () => {
    const CardComp = (props: any) =>
      createElement(
        'div',
        { 'data-testid': 'card' },
        createElement('div', { 'data-testid': 'title' }, props.title),
        createElement('div', { 'data-testid': 'extra' }, props.extra),
        props.children,
      );
    const node: CompiledNode = {
      Component: CardComp,
      componentType: 'Card',
      staticProps: {},
      dynamicProps: {},
      compiledSlots: {
        title: {
          Component: 'span',
          componentType: 'Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('标题', () => '标题'),
          allDeps: [],
        },
        extra: {
          Component: 'a',
          componentType: 'Link',
          staticProps: { href: '#' },
          dynamicProps: {},
          childrenFn: expr('更多', () => '更多'),
          allDeps: [],
        },
      },
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByText('标题')).toBeTruthy();
    expect(screen.getByText('更多')).toBeTruthy();
  });

  it('ReactNode prop 表达式返回 schema-like 对象时会转换为组件', () => {
    const CardComp = (props: any) =>
      createElement('div', { 'data-testid': 'card' }, props.title, props.children);
    const node: CompiledNode = {
      Component: CardComp,
      componentType: 'Card',
      staticProps: {},
      dynamicProps: {
        title: expr('{{state.titleNode}}', (ctx) => ctx.state.titleNode),
      },
      childrenFn: expr('内容', () => '内容'),
      allDeps: ['state.titleNode'],
    };

    renderWithContext(
      node,
      {
        titleNode: {
          id: 'title-button',
          component: 'Button',
          props: { type: 'button' },
          children: '标题按钮',
        },
      },
      undefined,
      { Button: 'button' },
    );

    const button = screen.getByRole('button', { name: '标题按钮' });
    expect(button.getAttribute('data-shenbi-node-id')).toBe('title-button');
    expect(screen.getByText('内容')).toBeTruthy();
  });

  it('children 表达式返回 Model schema-like 对象时使用内置 Model 渲染', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const node: CompiledNode = {
      id: 'cards-container',
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('{{state.records}}', (ctx) =>
        ctx.state.records.map((record: any, index: number) => ({
          id: `model-${index}`,
          component: 'Model',
          props: {
            fileId: 'user-card',
            params: { record },
          },
        })),
      ),
      allDeps: ['state.records'],
    };
    const runtime = createMockRuntime({ records: [{ userCode: 'u1' }] });
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    const placeholder = screen.getByTestId('shenbi-model-placeholder');
    expect(placeholder.parentElement?.getAttribute('data-shenbi-node-id')).toBe('model-0');
    expect(placeholder.parentElement?.getAttribute('data-shenbi-component-type')).toBe('Model');
    warnSpy.mockRestore();
  });

  it('未知 schema-like 组件回退 Fragment 时不会透传业务 props', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const node: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('{{state.child}}', (ctx) => ctx.state.child),
      allDeps: ['state.child'],
    };

    renderWithContext(node, {
      child: {
        id: 'unknown-node',
        component: 'UnknownWidget',
        props: { fileId: 'unexpected' },
        children: 'fallback child',
      },
    });

    expect(screen.getByText('fallback child')).toBeTruthy();
    expect(
      errorSpy.mock.calls.some((args) => args.join(' ').includes('Invalid prop `fileId`')),
    ).toBe(false);
    errorSpy.mockRestore();
  });

  it('compiledPropNodes 会渲染到对应 prop 上', () => {
    const DescriptionsItemComp = (props: any) =>
      createElement(
        'div',
        null,
        createElement('div', { 'data-testid': 'label' }, props.label),
        createElement('div', { 'data-testid': 'content' }, props.children),
      );
    const node: CompiledNode = {
      Component: DescriptionsItemComp,
      componentType: 'Descriptions.Item',
      staticProps: { children: ['张明'] },
      dynamicProps: {},
      compiledPropNodes: {
        label: {
          Component: 'span',
          componentType: 'Typography.Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('姓名', () => '姓名'),
          allDeps: [],
        },
      },
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByTestId('label').textContent).toContain('姓名');
    expect(screen.getByTestId('content').textContent).toContain('张明');
  });

  it('Descriptions 将 compiledChildren 转换为 items prop，确保 label/value 不丢失', () => {
    // 模拟 antd Descriptions 的行为：通过 items prop 渲染 label 和 children
    const DescComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'div',
        { 'data-testid': 'descriptions' },
        ...items.map((item: any) =>
          createElement(
            'div',
            { key: item.key, 'data-testid': `item-${item.key}` },
            createElement('span', { 'data-testid': `label-${item.key}` }, item.label),
            createElement('span', { 'data-testid': `value-${item.key}` }, item.children),
          ),
        ),
      );
    };

    const node: CompiledNode = {
      Component: DescComp,
      componentType: 'Descriptions',
      staticProps: { bordered: true, column: 2 },
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'item-name',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '姓名', children: '张明' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'item-id',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '工号', children: 'EMP001' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'item-dept',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '部门' },
          dynamicProps: {},
          compiledChildren: [
            {
              Component: 'span',
              componentType: 'Typography.Text',
              staticProps: {},
              dynamicProps: {},
              childrenFn: expr('技术部', () => '技术部'),
              allDeps: [],
            },
          ],
          allDeps: [],
        },
        {
          id: 'item-status',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{state.detail.status}}', (ctx) => ctx.state.status),
          allDeps: ['state.status'],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node, { status: '在职' });

    // 验证 items 被正确传递
    expect(screen.getByTestId('descriptions')).toBeTruthy();

    // 静态 label + 静态 children
    expect(screen.getByTestId('label-item-name').textContent).toBe('姓名');
    expect(screen.getByTestId('value-item-name').textContent).toBe('张明');

    expect(screen.getByTestId('label-item-id').textContent).toBe('工号');
    expect(screen.getByTestId('value-item-id').textContent).toBe('EMP001');

    // 静态 label + compiledChildren
    expect(screen.getByTestId('label-item-dept').textContent).toBe('部门');
    expect(screen.getByTestId('value-item-dept').textContent).toContain('技术部');

    // 动态 children（childrenFn 路径）
    expect(screen.getByTestId('value-item-status').textContent).toBe('在职');
  });

  it('Descriptions.Item name 会从父级 dataSource 读取显示值', () => {
    const DescComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'div',
        {
          'data-testid': 'descriptions',
          'data-has-datasource': String('dataSource' in props),
        },
        ...items.map((item: any) =>
          createElement(
            'div',
            {
              key: item.key,
              'data-testid': `item-${item.key}`,
              'data-shenbi-binding-name': item['data-shenbi-binding-name'],
            },
            createElement('span', { 'data-testid': `label-${item.key}` }, item.label),
            createElement('span', { 'data-testid': `value-${item.key}` }, item.children),
          ),
        ),
      );
    };

    const node: CompiledNode = {
      Component: DescComp,
      componentType: 'Descriptions',
      staticProps: {
        dataSource: {
          applicant: '张三',
          department: { name: '技术研发部' },
          approved: true,
        },
      },
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'item-applicant',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '申请人', name: 'applicant', children: '占位值' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'item-department',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '部门', name: 'department.name' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'item-approved',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '审批', name: 'approved' },
          dynamicProps: {},
          allDeps: [],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByTestId('value-item-applicant').textContent).toBe('张三');
    expect(screen.getByTestId('value-item-department').textContent).toBe('技术研发部');
    expect(screen.getByTestId('value-item-approved').textContent).toBe('true');
    expect(screen.getByTestId('descriptions').getAttribute('data-has-datasource')).toBe('false');
    expect(screen.getByTestId('item-item-applicant').getAttribute('data-shenbi-binding-name')).toBe(
      'applicant',
    );
  });

  it('设计态 Descriptions.Item 会生成 label/content 虚拟选区标记', () => {
    const DescComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'table',
        { 'data-testid': 'descriptions' },
        createElement(
          'tbody',
          null,
          ...items.map((item: any) =>
            createElement(
              'tr',
              { key: item.key },
              createElement(
                'td',
                {
                  className: 'ant-descriptions-item-label',
                  style: { ...item.labelStyle, ...item.styles?.label },
                  'data-testid': `label-cell-${item.key}`,
                },
                item.label,
              ),
              createElement(
                'td',
                {
                  className: 'ant-descriptions-item-content',
                  style: { ...item.contentStyle, ...item.styles?.content },
                  'data-testid': `content-cell-${item.key}`,
                },
                item.children,
              ),
            ),
          ),
        ),
      );
    };
    const node: CompiledNode = {
      Component: DescComp,
      componentType: 'Descriptions',
      staticProps: {
        dataSource: {
          applicant: '张三',
        },
      },
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'item-applicant',
          Component: 'div',
          componentType: 'Descriptions.Item',
          staticProps: { label: '申请人', name: 'applicant' },
          dynamicProps: {},
          allDeps: [],
        },
      ],
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    const labelMarker = document.querySelector(
      '[data-shenbi-node-id="__DESCRIPTIONS_LABEL_item-applicant"]',
    );
    const contentMarker = document.querySelector(
      '[data-shenbi-node-id="__DESCRIPTIONS_CONTENT_item-applicant"]',
    );

    expect(labelMarker).not.toBeNull();
    expect(labelMarker?.getAttribute('data-shenbi-select-node-id')).toBe('item-applicant');
    expect(labelMarker?.getAttribute('data-shenbi-component-type')).toBe('Descriptions.Item.Label');
    expect(labelMarker?.getAttribute('data-shenbi-binding-name')).toBe('applicant');
    expect(labelMarker?.getAttribute('data-shenbi-overlay-cell')).toBe('descriptions-cell');
    expect(contentMarker).not.toBeNull();
    expect(contentMarker?.getAttribute('data-shenbi-select-node-id')).toBe('item-applicant');
    expect(contentMarker?.getAttribute('data-shenbi-component-type')).toBe(
      'Descriptions.Item.Content',
    );
    expect(contentMarker?.getAttribute('data-shenbi-binding-name')).toBe('applicant');
    expect(screen.getByTestId('label-cell-item-applicant').style.position).toBe('relative');
    expect(screen.getByTestId('content-cell-item-applicant').style.position).toBe('relative');
    expect(screen.getByTestId('content-cell-item-applicant').textContent).toContain('张三');
  });

  it('Timeline 将 compiledChildren 转换为 items prop，确保 content 不丢失', () => {
    const TimelineComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'div',
        { 'data-testid': 'timeline' },
        ...items.map((item: any) =>
          createElement(
            'div',
            { key: item.key, 'data-testid': `tl-${item.key}` },
            createElement('span', { 'data-testid': `tl-color-${item.key}` }, item.color ?? ''),
            createElement('span', { 'data-testid': `tl-content-${item.key}` }, item.children),
          ),
        ),
      );
    };

    const node: CompiledNode = {
      Component: TimelineComp,
      componentType: 'Timeline',
      staticProps: { mode: 'left' },
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'tl-1',
          Component: 'div',
          componentType: 'Timeline.Item',
          staticProps: { color: 'green', children: '入职通过试用期' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'tl-2',
          Component: 'div',
          componentType: 'Timeline.Item',
          staticProps: { color: 'blue' },
          dynamicProps: {},
          childrenFn: expr('{{state.latest}}', (ctx) => ctx.state.latest),
          allDeps: ['state.latest'],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node, { latest: '完成季度考核' });
    expect(screen.getByTestId('tl-content-tl-1').textContent).toBe('入职通过试用期');
    expect(screen.getByTestId('tl-color-tl-1').textContent).toBe('green');
    expect(screen.getByTestId('tl-content-tl-2').textContent).toBe('完成季度考核');
  });

  it('Timeline 子项 children 是普通对象时不会让 span 渲染崩溃', () => {
    const TimelineComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'div',
        { 'data-testid': 'timeline' },
        ...items.map((item: any) =>
          createElement(
            'div',
            { key: item.key, 'data-testid': `tl-${item.key}` },
            createElement('span', { 'data-testid': `tl-content-${item.key}` }, item.children),
          ),
        ),
      );
    };

    const node: CompiledNode = {
      Component: TimelineComp,
      componentType: 'Timeline',
      staticProps: {},
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'tl-object',
          Component: 'div',
          componentType: 'Timeline.Item',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{state.latest}}', (ctx) => ctx.state.latest),
          allDeps: ['state.latest'],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node, { latest: {} });

    expect(screen.getByTestId('tl-content-tl-object').textContent).toBe('{}');
  });

  it('Tabs 将 compiledChildren 转换为 items prop，并兼容旧 tab 到 label', () => {
    const TabsComp = (props: any) => {
      const items = props.items ?? [];
      return createElement(
        'div',
        { 'data-testid': 'tabs' },
        ...items.map((item: any) =>
          createElement(
            'div',
            { key: item.key, 'data-testid': `tab-${item.key}` },
            createElement('span', { 'data-testid': `tab-label-${item.key}` }, item.label ?? ''),
            createElement('span', { 'data-testid': `tab-legacy-${item.key}` }, String(item.tab)),
            createElement('span', { 'data-testid': `tab-content-${item.key}` }, item.children),
          ),
        ),
      );
    };

    const node: CompiledNode = {
      Component: TabsComp,
      componentType: 'Tabs',
      staticProps: {},
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'pane-1',
          Component: 'div',
          componentType: 'Tabs.TabPane',
          staticProps: { tab: '基本信息', children: '内容一' },
          dynamicProps: {},
          allDeps: [],
        },
        {
          id: 'pane-2',
          Component: 'div',
          componentType: 'Tabs.TabPane',
          staticProps: { tab: '详细资料' },
          dynamicProps: {},
          compiledChildren: [
            {
              Component: 'span',
              componentType: 'Typography.Text',
              staticProps: {},
              dynamicProps: {},
              childrenFn: expr('详细内容', () => '详细内容'),
              allDeps: [],
            },
          ],
          allDeps: [],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);
    expect(screen.getByTestId('tab-label-pane-1').textContent).toBe('基本信息');
    expect(screen.getByTestId('tab-legacy-pane-1').textContent).toBe('undefined');
    expect(screen.getByTestId('tab-content-pane-1').textContent).toBe('内容一');
    expect(screen.getByTestId('tab-label-pane-2').textContent).toBe('详细资料');
    expect(screen.getByTestId('tab-legacy-pane-2').textContent).toBe('undefined');
    expect(screen.getByTestId('tab-content-pane-2').textContent).toContain('详细内容');
  });

  it('文本 children 表达式: {{state.msg}} 正确显示', () => {
    const node: CompiledNode = {
      Component: 'p',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('{{state.msg}}', (ctx) => ctx.state.msg),
      allDeps: ['state.msg'],
    };
    renderWithContext(node, { msg: 'Hello World' });
    expect(screen.getByText('Hello World')).toBeTruthy();
  });

  it('静态 children: staticProps.children 会被渲染', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: { children: '静态文本' },
      dynamicProps: {},
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByText('静态文本')).toBeTruthy();
  });

  it('事件绑定: onClick 触发 executeActions', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleSubmit' }];
    const node: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {},
      events: { onClick: chain },
      childrenFn: expr('Click', () => 'Click'),
      allDeps: [],
    };
    const { runtime } = renderWithContext(node);
    await userEvent.click(screen.getByText('Click'));
    expect(runtime.__executedActions).toHaveLength(1);
    expect(runtime.__executedActions[0]!.actions).toBe(chain);
  });

  it('事件绑定: disabled eventMeta 不绑定事件且保留事件链', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleSubmit' }];
    const node: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {},
      events: { onClick: chain },
      eventMeta: { onClick: { enabled: false } },
      childrenFn: expr('DisabledClick', () => 'DisabledClick'),
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);

    await userEvent.click(screen.getByText('DisabledClick'));

    expect(runtime.__executedActions).toHaveLength(0);
    expect(node.events?.onClick).toBe(chain);
  });

  it('事件绑定: 会把 extraContext 透传给 executeActions', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleSubmit' }];
    const node: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {},
      events: { onClick: chain },
      childrenFn: expr('ClickWithCtx', () => 'ClickWithCtx'),
      allDeps: [],
    };
    const { runtime } = renderWithContext(node, {}, { record: { id: 1 }, index: 0 });
    await userEvent.click(screen.getByText('ClickWithCtx'));
    expect(runtime.__executedActions).toHaveLength(1);
    expect(runtime.__executedActions[0]?.extraContext).toEqual({ record: { id: 1 }, index: 0 });
  });

  it('注入 props: 透传到真实组件并与 schema 事件组合执行', async () => {
    const injectedOnChange = vi.fn();
    const chain = [{ type: 'callMethod' as const, name: 'handleChange' }];

    const InputLike = (props: { value?: string; onChange?: (value: string) => void }) =>
      createElement('button', { onClick: () => props.onChange?.('next') }, props.value ?? '');

    const node: CompiledNode = {
      Component: InputLike,
      componentType: 'Input',
      staticProps: { value: 'schema-value' },
      dynamicProps: {},
      events: {
        onChange: chain,
      },
      allDeps: [],
    };

    const view = renderWithContext(node);
    render(
      createElement(
        ShenbiContext,
        { value: { runtime: view.runtime, resolver: view.resolver, mode: 'runtime' as const } },
        createElement(NodeRenderer, {
          node,
          value: 'injected-value',
          onChange: injectedOnChange,
        }),
      ),
    );

    await userEvent.click(screen.getByText('injected-value'));
    expect(injectedOnChange).toHaveBeenCalledWith('next');
    expect(view.runtime.__executedActions).toHaveLength(1);
    expect(view.runtime.__executedActions[0]?.actions).toBe(chain);
    expect(view.runtime.__executedActions[0]?.eventData).toBe('next');
  });

  it('事件绑定: 支持路径事件（如 rowSelection.onChange）', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleSelect' }];
    const TableLike = (props: { rowSelection?: { onChange?: (keys: number[]) => void } }) =>
      createElement(
        'button',
        {
          onClick: () => props.rowSelection?.onChange?.([1, 2]),
        },
        'trigger-select',
      );

    const node: CompiledNode = {
      Component: TableLike,
      componentType: 'Table',
      staticProps: {
        rowSelection: {},
      },
      dynamicProps: {},
      events: {
        'rowSelection.onChange': chain,
      },
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);
    await userEvent.click(screen.getByText('trigger-select'));
    expect(runtime.__executedActions).toHaveLength(1);
    expect(runtime.__executedActions[0]?.actions).toBe(chain);
    expect(runtime.__executedActions[0]?.eventData).toEqual([1, 2]);
  });

  it('事件绑定: 兼容误写在 props 内的嵌套 ActionChain 事件', async () => {
    const chain = [
      { type: 'setState' as const, key: 'selectedRowKeys', value: '{{event[0]}}' },
      { type: 'setState' as const, key: 'selectedRows', value: '{{event[1]}}' },
    ];
    const TableLike = (props: {
      rowSelection?: {
        selectedRowKeys?: number[];
        onChange?: (keys: number[], rows: any[]) => void;
      };
    }) =>
      createElement(
        'button',
        {
          onClick: () => props.rowSelection?.onChange?.([3], [{ id: 3 }]),
        },
        'trigger-prop-select',
      );

    const node: CompiledNode = {
      Component: TableLike,
      componentType: 'Table',
      staticProps: {
        rowSelection: {
          selectedRowKeys: [],
          onChange: chain,
        },
      },
      dynamicProps: {},
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);
    await userEvent.click(screen.getByText('trigger-prop-select'));
    expect(runtime.__executedActions).toHaveLength(1);
    expect(runtime.__executedActions[0]?.actions).toBe(chain);
    expect(runtime.__executedActions[0]?.eventData).toEqual([[3], [{ id: 3 }]]);
  });

  it('事件绑定: 多参数事件会注入 event 参数数组', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleTableChange' }];
    const TableLike = (props: { onChange?: (...args: any[]) => void }) =>
      createElement(
        'button',
        {
          onClick: () =>
            props.onChange?.(
              { current: 2, pageSize: 20 },
              { status: ['enabled'] },
              { field: 'name', order: 'ascend' },
            ),
        },
        'trigger-table-change',
      );

    const node: CompiledNode = {
      Component: TableLike,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: {},
      events: {
        onChange: chain,
      },
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);
    await userEvent.click(screen.getByText('trigger-table-change'));
    expect(runtime.__executedActions).toHaveLength(1);
    expect(runtime.__executedActions[0]?.eventData).toEqual([
      { current: 2, pageSize: 20 },
      { status: ['enabled'] },
      { field: 'name', order: 'ascend' },
    ]);
  });

  it('事件绑定: executeActions reject 会被捕获避免未处理异常', async () => {
    const chain = [{ type: 'callMethod' as const, name: 'handleReject' }];
    const executeError = new Error('boom');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const node: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {},
      events: { onClick: chain },
      childrenFn: expr('ClickReject', () => 'ClickReject'),
      allDeps: [],
    };

    const { runtime } = renderWithContext(node);
    runtime.executeActions = vi.fn(async () => {
      throw executeError;
    });

    await userEvent.click(screen.getByText('ClickReject'));
    await Promise.resolve();

    expect(errorSpy).toHaveBeenCalledWith('[shenbi] executeActions failed', executeError);
  });

  it('嵌套: Container > Card > Button 递归正确', () => {
    const button: CompiledNode = {
      Component: 'button',
      componentType: 'Button',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('OK', () => 'OK'),
      allDeps: [],
    };
    const card: CompiledNode = {
      Component: 'div',
      componentType: 'Card',
      staticProps: { 'data-testid': 'nested-card' },
      dynamicProps: {},
      compiledChildren: [button],
      allDeps: [],
    };
    const container: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: { 'data-testid': 'nested-container' },
      dynamicProps: {},
      compiledChildren: [card],
      allDeps: [],
    };
    renderWithContext(container);
    const containerEl = screen.getByTestId('nested-container');
    expect(containerEl).toBeTruthy();
    expect(screen.getByTestId('nested-card')).toBeTruthy();
    expect(screen.getByText('OK')).toBeTruthy();
  });

  it('Dropdown.Item 展开内容渲染失败时显示该项的 fallback', () => {
    const leaf: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      allDeps: [],
    };
    const item: CompiledNode = {
      ...leaf,
      componentType: 'Dropdown.Item',
      errorBoundary: { fallback: { ...leaf, staticProps: { children: '面板加载失败' } } },
      compiledChildren: [
        {
          ...leaf,
          Component: () => {
            throw new Error('Panel failed');
          },
        },
      ],
    };
    // Like the native Dropdown, render the popup from the direct Item's children.
    renderWithContext({
      ...leaf,
      componentType: 'Dropdown',
      Component: ({ children }) => children[0].props.children,
      compiledChildren: [item],
    });
    expect(screen.getByText('面板加载失败')).toBeTruthy();
  });

  it('未知组件: 显示红色错误框', () => {
    const node: CompiledNode = {
      Component: null,
      componentType: 'NonExistent',
      staticProps: {},
      dynamicProps: {},
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByText('未知组件: NonExistent')).toBeTruthy();
  });

  it('permission: 无权限则不渲染', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      permission: 'admin',
      childrenFn: expr('secret', () => 'secret'),
      allDeps: [],
    };
    renderWithContext(node, { __permissions: ['user'] });
    expect(screen.queryByText('secret')).toBeNull();
  });

  it('loop + if(在 loop 节点上): 循环内条件过滤', () => {
    const node: CompiledNode = {
      Component: 'div',
      componentType: 'Container',
      staticProps: {},
      dynamicProps: {},
      ifFn: expr('{{item.visible}}', (ctx) => ctx.item?.visible),
      loop: {
        dataFn: expr('{{state.items}}', (ctx) => ctx.state.items),
        itemKey: 'item',
        indexKey: 'index',
        keyFn: expr('{{index}}', (ctx) => ctx.index),
        body: {
          Component: 'span',
          componentType: 'Tag',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{item.name}}', (ctx) => ctx.item?.name),
          allDeps: [],
        },
      },
      allDeps: ['state.items'],
    };
    renderWithContext(node, {
      items: [
        { name: 'Show', visible: true },
        { name: 'Hide', visible: false },
      ],
    });
    expect(screen.getByText('Show')).toBeTruthy();
    expect(screen.queryByText('Hide')).toBeNull();
  });

  it('permission: 有权限则正常渲染', () => {
    const node: CompiledNode = {
      Component: 'span',
      componentType: 'Text',
      staticProps: {},
      dynamicProps: {},
      permission: 'admin',
      childrenFn: expr('secret', () => 'secret'),
      allDeps: [],
    };
    renderWithContext(node, { __permissions: ['admin', 'user'] });
    expect(screen.getByText('secret')).toBeTruthy();
  });

  it('columns: render 函数正确生成', () => {
    const TableComp = (props: any) => {
      const cols = props.columns ?? [];
      return createElement(
        'table',
        null,
        createElement(
          'tbody',
          null,
          createElement(
            'tr',
            null,
            cols.map((col: any, i: number) =>
              createElement(
                'td',
                { key: i },
                col.render ? col.render('val', { name: 'test' }, 0) : col.title,
              ),
            ),
          ),
        ),
      );
    };
    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
          compiledRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('{{record.name}}', (ctx) => ctx.record?.name),
            allDeps: [],
          },
        },
      ],
      allDeps: [],
    };
    renderWithContext(node);
    expect(screen.getByText('test')).toBeTruthy();
  });

  it('设计态 Table 有 pagination 配置时保留分页并补足可见页数', () => {
    const TableComp = (props: any) =>
      createElement(
        'div',
        {
          'data-testid': 'design-table-props',
        },
        JSON.stringify({
          pagination: props.pagination,
          rowCount: props.dataSource?.length ?? 0,
        }),
      );
    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {
        pagination: { current: 1, pageSize: 10, total: 0 },
      },
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
        },
      ],
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    const props = JSON.parse(screen.getByTestId('design-table-props').textContent ?? '{}');
    expect(props.rowCount).toBe(1);
    expect(props.pagination).toEqual({ current: 1, pageSize: 10, total: 11 });
  });

  it('设计态 Table 未配置 pagination 时仍关闭分页', () => {
    const TableComp = (props: any) =>
      createElement(
        'div',
        {
          'data-testid': 'design-table-props',
        },
        JSON.stringify({ pagination: props.pagination }),
      );
    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
        },
      ],
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    const props = JSON.parse(screen.getByTestId('design-table-props').textContent ?? '{}');
    expect(props.pagination).toBe(false);
  });

  it('设计态 Table 不在表头显示 dataIndex 标识且单元格占位不重复显示字段名', () => {
    const TableComp = (props: any) => {
      const col = props.columns?.[0];
      const headerProps = col.onHeaderCell?.(col) ?? {};
      const cellProps = col.onCell?.({}, 0) ?? {};
      return createElement(
        'table',
        null,
        createElement(
          'thead',
          null,
          createElement(
            'tr',
            null,
            createElement('th', { ...headerProps, 'data-testid': 'table-head' }, col.title),
          ),
        ),
        createElement(
          'tbody',
          null,
          createElement(
            'tr',
            null,
            createElement('td', { ...cellProps, 'data-testid': 'table-cell' }, col.render?.()),
          ),
        ),
      );
    };
    const node: CompiledNode = {
      id: 'user-table',
      Component: TableComp,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: '用户名', dataIndex: 'userName' },
        },
      ],
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();

    render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    expect(screen.queryByTestId('table-column-data-index-badge')).toBeNull();
    expect(screen.getByTestId('table-head').textContent).toContain('用户名');
    expect(screen.getByTestId('table-cell').textContent).toBe('拖入内容');
    expect(screen.getByTestId('table-head').getAttribute('data-shenbi-node-id')).toBe(
      '__TABLE_COLUMN_user-table_0',
    );
    expect(screen.getByTestId('table-head').getAttribute('data-shenbi-component-type')).toBe(
      'Table.Column',
    );
    expect(screen.getByTestId('table-cell').getAttribute('data-shenbi-node-id')).toBe(
      '__TABLE_BODY_user-table_0',
    );
    expect(screen.getByTestId('table-cell').getAttribute('data-shenbi-component-type')).toBe(
      'Table.Body',
    );
    expect(screen.getByTestId('table-cell').style.position).toBe('relative');
    expect(screen.getByTestId('table-cell').getAttribute('data-shenbi-overlay-group')).toBe(
      '__TABLE_BODY_user-table_0',
    );
    expect(screen.getByTestId('table-cell').getAttribute('data-shenbi-select-node-id')).toBe(
      'user-table',
    );
    expect(screen.getByTestId('table-head').getAttribute('data-shenbi-binding-name')).toBe(
      'userName',
    );
    expect(screen.getByTestId('table-cell').getAttribute('data-shenbi-binding-name')).toBe(
      'userName',
    );
    const placeholder = screen.getByTestId('table-cell').firstElementChild as HTMLElement | null;
    expect(placeholder?.style.position).toBe('absolute');
    expect(placeholder?.style.inset).toBe('0');
  });

  it('columns: dynamicConfig 会在渲染时求值', () => {
    const TableComp = (props: any) =>
      createElement('div', { 'data-testid': 'sorter-type' }, typeof props.columns?.[0]?.sorter);

    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {},
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
          dynamicConfig: {
            sorter: expr('{{state.enableSorter}}', (ctx) =>
              ctx.state.enableSorter ? (a: number, b: number) => a - b : false,
            ),
          },
        },
      ],
      allDeps: [],
    };

    renderWithContext(node, { enableSorter: true });
    expect(screen.getByTestId('sorter-type').textContent).toBe('function');
  });

  it('columns: editable 行命中 editingKey 时优先渲染 editRender', () => {
    const TableComp = (props: any) => {
      const row = { id: 1, name: 'Alice' };
      const col = props.columns?.[0];
      return createElement('div', null, col?.render?.('Alice', row, 0));
    };

    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {
        rowKey: 'id',
        editable: { editingKey: 1 },
      },
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
          compiledRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('展示态', () => '展示态'),
            allDeps: [],
          },
          compiledEditRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('编辑态', () => '编辑态'),
            allDeps: [],
          },
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);
    expect(screen.getByText('编辑态')).toBeTruthy();
    expect(screen.queryByText('展示态')).toBeNull();
  });

  it('columns: 未命中 editingKey 时渲染普通 render', () => {
    const TableComp = (props: any) => {
      const row = { id: 2, name: 'Bob' };
      const col = props.columns?.[0];
      return createElement('div', null, col?.render?.('Bob', row, 0));
    };

    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {
        rowKey: 'id',
        editable: { editingKey: 1 },
      },
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
          compiledRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('展示态', () => '展示态'),
            allDeps: [],
          },
          compiledEditRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('编辑态', () => '编辑态'),
            allDeps: [],
          },
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);
    expect(screen.getByText('展示态')).toBeTruthy();
    expect(screen.queryByText('编辑态')).toBeNull();
  });

  it('columns: 仅有 editRender 且未命中 editingKey 时回退为文本', () => {
    const TableComp = (props: any) => {
      const row = { id: 2, name: 'Charlie' };
      const col = props.columns?.[0];
      return createElement('div', null, col?.render?.('原始文本', row, 0));
    };

    const node: CompiledNode = {
      Component: TableComp,
      componentType: 'Table',
      staticProps: {
        rowKey: 'id',
        editable: { editingKey: 1 },
      },
      dynamicProps: {},
      compiledColumns: [
        {
          config: { title: 'Name', dataIndex: 'name' },
          compiledEditRender: {
            Component: 'span',
            componentType: 'Text',
            staticProps: {},
            dynamicProps: {},
            childrenFn: expr('编辑态', () => '编辑态'),
            allDeps: [],
          },
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);
    expect(screen.getByText('原始文本')).toBeTruthy();
  });

  it('Calendar 未配置日期格模板时保持原生渲染函数不变', () => {
    const nativeRender = vi.fn(() => createElement('span', null, 'native-custom-cell'));
    const CalendarComp = (props: any) =>
      createElement('div', null, props.fullCellRender?.({}, { type: 'date' }));
    const node: CompiledNode = {
      id: 'calendar-native',
      Component: CalendarComp,
      componentType: 'Calendar',
      staticProps: { fullCellRender: nativeRender },
      dynamicProps: {},
      allDeps: [],
    };

    renderWithContext(node);

    expect(nativeRender).toHaveBeenCalledTimes(1);
    expect(screen.getByText('native-custom-cell')).toBeTruthy();
  });

  it('Calendar 日期格模板收到 calendarDate、calendarInfo 和 originNode 上下文', () => {
    const date = { format: () => '2026-08-10' };
    const originNode = createElement('span', null, 'origin-cell');
    const CalendarComp = (props: any) =>
      createElement(
        'div',
        null,
        props.fullCellRender?.(date, { type: 'date', originNode, today: date }),
      );
    const node: CompiledNode = {
      id: 'calendar-template',
      Component: CalendarComp,
      componentType: 'Calendar',
      staticProps: {},
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'calendar-template-text',
          Component: 'span',
          componentType: 'Typography.Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{ calendarDate }}', (ctx) => {
            const scoped = ctx as any;
            return `${scoped.calendarDate.format('YYYY-MM-DD')}|${scoped.calendarInfo.type}|${
              scoped.originNode ? 'origin' : 'missing'
            }`;
          }),
          allDeps: [],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByText('2026-08-10|date|origin')).toBeTruthy();
    expect(screen.queryByText('origin-cell')).toBeNull();
  });

  it('Calendar 日期格模板只替换月视图日期格，年视图月份格保留 originNode', () => {
    const date = { format: () => '2026-08-10' };
    const CalendarComp = (props: any) =>
      createElement(
        'div',
        null,
        props.fullCellRender?.(date, {
          type: 'month',
          originNode: createElement('span', null, 'native-month-cell'),
          today: date,
        }),
      );
    const node: CompiledNode = {
      id: 'calendar-year',
      Component: CalendarComp,
      componentType: 'Calendar',
      staticProps: {},
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'calendar-year-template',
          Component: 'span',
          componentType: 'Typography.Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('template-cell', () => 'template-cell'),
          allDeps: [],
        },
      ],
      allDeps: [],
    };

    renderWithContext(node);

    expect(screen.getByText('native-month-cell')).toBeTruthy();
    expect(screen.queryByText('template-cell')).toBeNull();
  });

  it('Calendar 高级渲染函数可返回 PageSchema 节点', () => {
    const CalendarComp = (props: any) =>
      createElement('div', null, props.cellRender?.({}, { type: 'date' }));
    const TextComp = (props: any) => createElement('span', props, props.children);
    const node: CompiledNode = {
      id: 'calendar-schema-render',
      Component: CalendarComp,
      componentType: 'Calendar',
      staticProps: {
        cellRender: () => ({
          id: 'calendar-schema-text',
          component: 'Typography.Text',
          props: { title: 'schema-node' },
          children: 'schema-rendered-cell',
        }),
      },
      dynamicProps: {},
      allDeps: [],
    };

    renderWithContext(node, {}, undefined, { 'Typography.Text': TextComp });

    expect(screen.getByText('schema-rendered-cell').getAttribute('title')).toBe('schema-node');
  });

  it('Calendar 模板优先于 fullCellRender，设计态仅一个重复实例携带节点选区标记', () => {
    const selectedDate = { format: () => '2026-08-10' };
    const otherDate = { format: () => '2026-08-11' };
    const CalendarComp = (props: any) =>
      createElement(
        'div',
        null,
        props.fullCellRender?.(selectedDate, {
          type: 'date',
          originNode: createElement('span', null, 'native-selected'),
          today: selectedDate,
        }),
        props.fullCellRender?.(otherDate, {
          type: 'date',
          originNode: createElement('span', null, 'native-other'),
          today: selectedDate,
        }),
      );
    const node: CompiledNode = {
      id: 'calendar-design',
      Component: CalendarComp,
      componentType: 'Calendar',
      staticProps: {
        defaultValue: selectedDate,
        fullCellRender: () => createElement('span', null, 'advanced-render'),
      },
      dynamicProps: {},
      compiledChildren: [
        {
          id: 'calendar-repeated-template',
          Component: 'span',
          componentType: 'Typography.Text',
          staticProps: {},
          dynamicProps: {},
          childrenFn: expr('{{ calendarDate }}', (ctx) =>
            (ctx as any).calendarDate.format('YYYY-MM-DD'),
          ),
          allDeps: [],
        },
      ],
      allDeps: [],
    };
    const runtime = createMockRuntime();
    const resolver = createMockResolver();
    const view = render(
      createElement(
        ShenbiContext,
        { value: { runtime, resolver, mode: 'design' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );

    expect(screen.getByText('2026-08-10')).toBeTruthy();
    expect(screen.getByText('2026-08-11')).toBeTruthy();
    expect(screen.queryByText('advanced-render')).toBeNull();
    expect(
      view.container.querySelectorAll('[data-shenbi-node-id="calendar-repeated-template"]'),
    ).toHaveLength(1);
  });

  it('Form: 自动创建实例并注册 ref，initialValues 变化时调用 setFieldsValue', () => {
    const formInstance = {
      setFieldsValue: vi.fn(),
      resetFields: vi.fn(),
      getFieldsValue: vi.fn(),
    };

    const FormComp = (props: any) =>
      createElement('form', { 'data-testid': 'form-root' }, props.children);
    (FormComp as any).useForm = vi.fn(() => [formInstance]);

    const node: CompiledNode = {
      id: 'user-form',
      Component: FormComp,
      componentType: 'Form',
      staticProps: {},
      dynamicProps: {
        initialValues: expr('{{state.formInitial}}', (ctx) => ctx.state.formInitial),
      },
      allDeps: ['state.formInitial'],
    };

    const view = renderWithContext(node, { formInitial: { name: 'Alice' } });
    expect((FormComp as any).useForm).toHaveBeenCalledTimes(1);
    expect(view.runtime.__refs['user-form']).toBe(formInstance);
    expect(formInstance.setFieldsValue).toHaveBeenCalledWith({ name: 'Alice' });

    view.runtime.state.formInitial = { name: 'Bob' };
    view.rerender(
      createElement(
        ShenbiContext,
        { value: { runtime: view.runtime, resolver: view.resolver, mode: 'runtime' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );
    expect(formInstance.setFieldsValue).toHaveBeenLastCalledWith({ name: 'Bob' });

    view.runtime.state.formInitial = {};
    view.rerender(
      createElement(
        ShenbiContext,
        { value: { runtime: view.runtime, resolver: view.resolver, mode: 'runtime' as const } },
        createElement(NodeRenderer, { node }),
      ),
    );
    expect(formInstance.setFieldsValue).toHaveBeenLastCalledWith({ name: undefined });

    view.unmount();
    expect(view.runtime.__refs['user-form']).toBeUndefined();
  });

  it('__fragment: 不注入 ref', () => {
    const node: CompiledNode = {
      id: 'frag',
      Component: null,
      componentType: '__fragment',
      staticProps: {},
      dynamicProps: {},
      childrenFn: expr('fragment', () => 'fragment'),
      allDeps: [],
    };
    const { runtime } = renderWithContext(node);
    expect(screen.getByText('fragment')).toBeTruthy();
    expect(runtime.__refs.frag).toBeUndefined();
  });

  it('ref: 组件卸载时会清理 runtime refs', () => {
    const node: CompiledNode = {
      id: 'inputRef',
      Component: 'input',
      componentType: 'Input',
      staticProps: { value: 'x', readOnly: true },
      dynamicProps: {},
      allDeps: [],
    };

    const view = renderWithContext(node);
    expect(view.runtime.__refs.inputRef).toBeTruthy();

    view.unmount();
    expect(view.runtime.__refs.inputRef).toBeUndefined();
  });
});
