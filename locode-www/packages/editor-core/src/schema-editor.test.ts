import { describe, expect, it } from 'vitest';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { validateDocument } from '@shenbi/schema';
import {
  appendSchemaNode,
  buildEditorTree,
  getSchemaNodeByTreeId,
  getTreeIdBySchemaNodeId,
  insertSchemaNodeAt,
  moveSchemaNode,
  normalizePageSchemaNodeIds,
  patchSchemaNodeColumns,
  patchSchemaNodeChildren,
  patchSchemaNodeEventMeta,
  patchSchemaNodeEvents,
  patchSchemaNodeLogic,
  patchSchemaNodeStyle,
  removeSchemaNode,
} from './schema-editor';

function createSchema(): PageSchema {
  return {
    id: 'test-page',
    name: 'test-page',
    body: {
      id: 'root',
      component: 'Container',
      children: [
        {
          id: 'submit-btn',
          component: 'Button',
          props: { type: 'primary' },
          events: {
            onClick: [{ type: 'callMethod', name: 'fetchUsers' }],
          },
          children: '查询',
        },
      ],
    },
  };
}

describe('schema-editor/patchSchemaNodeEvents', () => {
  it('能统一补齐缺失的组件节点 id', () => {
    const schema: PageSchema = {
      id: 'leave-list',
      name: 'leave-list',
      body: {
        component: 'Container',
        children: [
          {
            component: 'Table',
            props: {
              columns: [
                {
                  title: '操作',
                  render: {
                    component: 'Space',
                    children: [
                      {
                        component: 'Button',
                        children: '查看',
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      } as SchemaNode,
    };

    const normalized = normalizePageSchemaNodeIds(schema);
    const body = normalized.body as SchemaNode;
    const table = (body.children as SchemaNode[])[0];
    const tableProps = table.props as { columns: Array<{ render: SchemaNode }> };
    const render = tableProps.columns[0].render;
    const button = (render.children as SchemaNode[])[0];

    expect(body.id).toBe('__auto_body');
    expect(table.id).toBe('__auto_body_children_0');
    expect(render.id).toBe('__auto_body_children_0_columns_0_render');
    expect(button.id).toBe('__auto_body_children_0_columns_0_render_children_0');
    expect((schema.body as SchemaNode).id).toBeUndefined();
  });

  it('preserves explicit IDs, including duplicates and whitespace, for the shared problem report', () => {
    const schema: PageSchema = {
      id: 'duplicate-page',
      name: 'duplicate-page',
      body: [
        { id: 'duplicate-node', component: 'Container' },
        { id: 'duplicate-node', component: 'Button' },
        { id: ' spaced-node ', component: 'Button' },
        { id: '', component: 'Button' },
        { component: 'Button' },
      ],
    };

    const normalized = normalizePageSchemaNodeIds(schema);
    const body = normalized.body as SchemaNode[];

    expect(body[0]?.id).toBe('duplicate-node');
    expect(body[1]?.id).toBe('duplicate-node');
    expect(body[2]?.id).toBe(' spaced-node ');
    expect(body[3]?.id).toBe('');
    expect(body[4]?.id).toBe('__auto_body_4');
    expect((schema.body as SchemaNode[])[4]?.id).toBeUndefined();
    expect(validateDocument({ kind: 'page', content: normalized })).toContainEqual(
      expect.objectContaining({
        code: 'page.nodeIdDuplicate',
        target: { path: '/body/1/id', nodeId: 'duplicate-node' },
      }),
    );
  });

  it('Calendar 日期格模板节点会同步显示在编辑器大纲树', () => {
    const schema: PageSchema = {
      id: 'calendar-page',
      body: {
        id: 'calendar-1',
        component: 'Calendar',
        children: [
          {
            id: 'calendar-cell-root',
            component: 'Container',
            children: [
              {
                id: 'calendar-cell-status',
                component: 'Tag',
                children: '出勤',
              },
            ],
          },
        ],
      },
    };

    const tree = buildEditorTree(schema);

    expect(tree[0]?.children?.[0]?.type).toBe('Container');
    expect(tree[0]?.children?.[0]?.children?.[0]?.type).toBe('Tag');
    expect(getTreeIdBySchemaNodeId(schema, 'calendar-cell-status')).toBe(
      'body.children.0.children.0',
    );
  });

  it('父节点已有 id 时使用父 id 作为子节点自动 id 基准', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'leave-table',
        component: 'Table',
        props: {
          columns: [
            {
              title: '操作',
              render: {
                component: 'Space',
                children: [{ component: 'Button', children: '查看' }],
              },
            },
          ],
        },
      },
    };

    const normalized = normalizePageSchemaNodeIds(schema);
    const body = normalized.body as SchemaNode;
    const tableProps = body.props as { columns: Array<{ render: SchemaNode }> };
    const render = tableProps.columns[0].render;
    const button = (render.children as SchemaNode[])[0];

    expect(render.id).toBe('__auto_leave-table_columns_0_render');
    expect(button.id).toBe('__auto_leave-table_columns_0_render_children_0');
  });

  it('能按 treeId 回写事件链', () => {
    const schema = createSchema();
    const next = patchSchemaNodeEvents(schema, 'body.children.0', {
      onClick: [
        { type: 'setState', key: 'keyword', value: 'User 3' },
        { type: 'callMethod', name: 'fetchUsers' },
      ],
    });

    expect(next).not.toBe(schema);
    const node = getSchemaNodeByTreeId(next, 'body.children.0');
    expect(node?.events?.onClick).toEqual([
      { type: 'setState', key: 'keyword', value: 'User 3' },
      { type: 'callMethod', name: 'fetchUsers' },
    ]);
  });

  it('treeId 不存在时返回原 schema', () => {
    const schema = createSchema();
    const next = patchSchemaNodeEvents(schema, 'body.children.99', {
      onClick: [],
    });
    expect(next).toBe(schema);
  });

  it('能按 treeId 回写事件启用元数据且不清空事件链', () => {
    const schema = createSchema();
    const next = patchSchemaNodeEventMeta(schema, 'body.children.0', {
      onClick: { enabled: false },
    });

    expect(next).not.toBe(schema);
    const node = getSchemaNodeByTreeId(next, 'body.children.0');
    expect(node?.eventMeta?.onClick?.enabled).toBe(false);
    expect(node?.events?.onClick).toEqual([{ type: 'callMethod', name: 'fetchUsers' }]);
  });

  it('能通过 schema node id 反查 treeId', () => {
    const schema = createSchema();
    expect(getTreeIdBySchemaNodeId(schema, 'submit-btn')).toBe('body.children.0');
    expect(getTreeIdBySchemaNodeId(schema, 'missing-id')).toBeUndefined();
  });

  it('能回写 style，且支持清空 style', () => {
    const schema = createSchema();
    const withStyle = patchSchemaNodeStyle(schema, 'body.children.0', {
      style: { display: 'none' },
    });
    expect(getSchemaNodeByTreeId(withStyle, 'body.children.0')?.style).toEqual({ display: 'none' });

    const cleared = patchSchemaNodeStyle(withStyle, 'body.children.0', { style: null });
    expect(getSchemaNodeByTreeId(cleared, 'body.children.0')?.style).toBeUndefined();
  });

  it('能回写 logic 字段 if/show/loop', () => {
    const schema = createSchema();
    const next = patchSchemaNodeLogic(schema, 'body.children.0', {
      if: '{{false}}',
      show: '{{state.visible}}',
      loop: { data: '{{state.list}}', itemKey: 'item', indexKey: 'index' },
    });
    const node = getSchemaNodeByTreeId(next, 'body.children.0');
    expect(node?.if).toBe('{{false}}');
    expect(node?.show).toBe('{{state.visible}}');
    expect(node?.loop).toEqual({ data: '{{state.list}}', itemKey: 'item', indexKey: 'index' });
  });

  it('能回写 columns，且支持清空 columns', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'table-node',
        component: 'Table',
        columns: [{ title: '姓名', dataIndex: 'name' }],
      },
    };

    const updated = patchSchemaNodeColumns(schema, 'body', [
      { title: '姓名', dataIndex: 'name', width: 180 },
      { title: '邮箱', dataIndex: 'email' },
    ]);
    expect(getSchemaNodeByTreeId(updated, 'body')?.columns).toEqual([
      { title: '姓名', dataIndex: 'name', width: 180 },
      { title: '邮箱', dataIndex: 'email' },
    ]);

    const cleared = patchSchemaNodeColumns(updated, 'body', null);
    expect(getSchemaNodeByTreeId(cleared, 'body')?.columns).toBeUndefined();
  });

  it('能回写 children，且支持清空 children', () => {
    const schema = createSchema();
    const updated = patchSchemaNodeChildren(schema, 'body.children.0', '提交查询');
    expect(getSchemaNodeByTreeId(updated, 'body.children.0')?.children).toBe('提交查询');

    const cleared = patchSchemaNodeChildren(updated, 'body.children.0', undefined);
    expect(getSchemaNodeByTreeId(cleared, 'body.children.0')?.children).toBeUndefined();
  });

  it('列树能兼容从 props.columns 读取旧格式表格定义', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'table-node',
        component: 'Table',
        props: {
          columns: [
            { title: '姓名', dataIndex: 'name' },
            {
              title: '状态',
              dataIndex: 'status',
              render: {
                id: 'status-tag',
                component: 'Tag',
                children: '{{text}}',
              },
            },
          ],
        },
      },
    };

    const tree = buildEditorTree(schema);
    expect(tree[0]?.children?.map((node) => node.name)).toEqual(['姓名', '状态']);
    expect(getTreeIdBySchemaNodeId(schema, 'status-tag')).toBe('body.props.columns.1.render');
    expect(getSchemaNodeByTreeId(schema, 'body.props.columns.1.render')?.id).toBe('status-tag');
  });

  it('props.columns render 内的子节点能通过真实 treeId 选中', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'table-node',
        component: 'Table',
        props: {
          columns: [
            {
              title: '操作',
              render: {
                id: 'action-space',
                component: 'Space',
                children: [
                  {
                    id: 'action-edit',
                    component: 'Button',
                    children: '编辑',
                  },
                ],
              },
            },
          ],
        },
      },
    };

    expect(getTreeIdBySchemaNodeId(schema, 'action-space')).toBe('body.props.columns.0.render');
    expect(getTreeIdBySchemaNodeId(schema, 'action-edit')).toBe(
      'body.props.columns.0.render.children.0',
    );
    expect(getSchemaNodeByTreeId(schema, 'body.props.columns.0.render.children.0')?.id).toBe(
      'action-edit',
    );
  });

  it('能回写表格列 render 节点 children', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'table-node',
        component: 'Table',
        columns: [
          { title: '姓名', dataIndex: 'name' },
          {
            title: '状态',
            dataIndex: 'status',
            render: {
              id: 'status-tag',
              component: 'Tag',
              children: '{{text}}',
            },
          },
        ],
      },
    };

    const updated = patchSchemaNodeChildren(schema, 'body.columns.1.render', '{{record.status}}');
    expect(getSchemaNodeByTreeId(updated, 'body.columns.1.render')?.children).toBe(
      '{{record.status}}',
    );
  });

  it('列树能兼容从 Table.children 里误写的列定义读取旧脏数据', () => {
    const schema: PageSchema = {
      id: 'table-page',
      name: 'table-page',
      body: {
        id: 'table-node',
        component: 'Table',
        columns: [{ title: '姓名', dataIndex: 'name' }],
        children: [
          null,
          {
            columns: {
              title: '状态',
              dataIndex: 'status',
              render: {
                id: 'status-tag',
                component: 'Tag',
                children: '{{text}}',
              },
            },
          },
        ],
      } as unknown as SchemaNode,
    };

    const tree = buildEditorTree(schema);
    expect(tree[0]?.children?.map((node) => node.name)).toEqual(['姓名', '状态']);
    expect(getTreeIdBySchemaNodeId(schema, 'status-tag')).toBe('body.children.1.columns.render');
  });

  it('能向根 body 追加节点，且会把单节点 body 提升为数组', () => {
    const schema = createSchema();
    const next = appendSchemaNode(schema, {
      id: 'table-1',
      component: 'Table',
    });

    expect(Array.isArray(next.body)).toBe(true);
    const body = next.body as typeof schema.body & Array<unknown>;
    expect(body).toHaveLength(2);
    expect(getSchemaNodeByTreeId(next, 'body.1')?.component).toBe('Table');
  });

  it('能按 index 插入到父节点 children', () => {
    const schema = createSchema();
    const next = insertSchemaNodeAt(
      schema,
      {
        id: 'input-1',
        component: 'Input',
      },
      0,
      'body',
    );

    expect(getSchemaNodeByTreeId(next, 'body.children.0')?.component).toBe('Input');
    expect(getSchemaNodeByTreeId(next, 'body.children.1')?.id).toBe('submit-btn');
  });

  it('能按 treeId 删除节点', () => {
    const schema = createSchema();
    const next = removeSchemaNode(schema, 'body.children.0');

    expect(getSchemaNodeByTreeId(next, 'body.children.0')).toBeUndefined();
    expect(Array.isArray(getSchemaNodeByTreeId(next, 'body')?.children)).toBe(true);
  });

  it('能在同一父节点内前后移动节点', () => {
    const schema: PageSchema = {
      id: 'move-page',
      name: 'move-page',
      body: [
        { id: 'first', component: 'Input' },
        { id: 'second', component: 'Button' },
        { id: 'third', component: 'Table' },
      ],
    };

    const movedForward = moveSchemaNode(schema, 'body.0', undefined, 3);
    expect((movedForward.body as SchemaNode[]).map((node) => node.id)).toEqual([
      'second',
      'third',
      'first',
    ]);

    const movedBackward = moveSchemaNode(movedForward, 'body.2', undefined, 0);
    expect((movedBackward.body as SchemaNode[]).map((node) => node.id)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });

  it('能跨容器移动节点', () => {
    const schema: PageSchema = {
      id: 'move-page',
      name: 'move-page',
      body: [
        {
          id: 'left',
          component: 'Container',
          children: [{ id: 'button-1', component: 'Button' }],
        },
        {
          id: 'right',
          component: 'Container',
          children: [{ id: 'input-1', component: 'Input' }],
        },
      ],
    };

    const next = moveSchemaNode(schema, 'body.0.children.0', 'body.1', 1);

    expect(
      (getSchemaNodeByTreeId(next, 'body.0')?.children as SchemaNode[]).map((node) => node.id),
    ).toEqual([]);
    expect(
      (getSchemaNodeByTreeId(next, 'body.1')?.children as SchemaNode[]).map((node) => node.id),
    ).toEqual(['input-1', 'button-1']);
  });

  it('能移动节点到根 body', () => {
    const schema = createSchema();
    const next = moveSchemaNode(schema, 'body.children.0', undefined, 1);

    expect(Array.isArray(next.body)).toBe(true);
    expect((next.body as SchemaNode[]).map((node) => node.id)).toEqual(['root', 'submit-btn']);
    expect(getSchemaNodeByTreeId(next, 'body.0.children.0')).toBeUndefined();
  });

  it('移动非法 treeId 时返回原 schema', () => {
    const schema = createSchema();
    expect(moveSchemaNode(schema, 'body.children.99', undefined, 0)).toBe(schema);
  });
});
