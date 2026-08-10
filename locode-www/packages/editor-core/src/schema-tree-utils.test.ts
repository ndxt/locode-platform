import { describe, expect, it, vi } from 'vitest';
import { calendarContract, type PageSchema, type SchemaNode } from '@shenbi/schema';
import {
  canSchemaNodeAcceptCanvasChildren,
  cloneSchemaNodeWithFreshIds,
  getInsertedNodeTreeId,
  getTreeArrayPosition,
  hasSchemaContent,
  isCanvasRootLevelTreeId,
  resolveCanvasDropPosition,
} from './schema-tree-utils';

describe('schema-tree-utils', () => {
  it('空 root-container 不会被视为页面内容', () => {
    expect(
      hasSchemaContent({
        id: 'page-1',
        body: [
          {
            id: 'root-container',
            component: 'Container',
            children: [],
          },
        ],
      } as PageSchema),
    ).toBe(false);
    expect(
      hasSchemaContent({
        id: 'page-1',
        body: [
          {
            id: 'root-container',
            component: 'Container',
            children: [
              {
                id: 'title-1',
                component: 'Typography.Title',
              },
            ],
          },
        ],
      } as PageSchema),
    ).toBe(true);
  });

  it('只允许容器节点接受 inside 落点', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'card-1',
          component: 'Card',
          children: [],
        },
        {
          id: 'input-1',
          component: 'Input',
        },
      ],
    };
    const resolveContract = (componentType: string) =>
      componentType === 'Card' ? { children: { type: 'nodes' } } : undefined;

    expect(canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'card-1', resolveContract)).toBe(
      true,
    );
    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'input-1', resolveContract),
    ).toBe(false);
    expect(
      resolveCanvasDropPosition(
        schema as PageSchema,
        {
          placement: 'inside',
          targetNodeSchemaId: 'input-1',
        },
        resolveContract,
      ),
    ).toBeUndefined();
  });

  it('Calendar 契约允许日期格模板节点拖入 children', () => {
    const schema = {
      id: 'calendar-page',
      body: [{ id: 'calendar-1', component: 'Calendar', children: [] }],
    };

    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'calendar-1', (componentType) =>
        componentType === 'Calendar' ? calendarContract : undefined,
      ),
    ).toBe(true);
  });

  it('mixed 组件会按当前 children 状态判断是否能作为容器', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'button-text',
          component: 'Button',
          children: '按钮',
        },
        {
          id: 'button-empty',
          component: 'Button',
          children: [],
        },
        {
          id: 'button-container',
          component: 'Button',
          children: [{ id: 'icon-1', component: 'Icon' }],
        },
        {
          id: 'card-empty',
          component: 'Card',
          children: [],
        },
        {
          id: 'card-legacy',
          component: 'Card',
        },
      ],
    };
    const resolveContract = (componentType: string) => {
      if (componentType === 'Button') {
        return { children: { type: 'mixed', default: '按钮' } };
      }
      if (componentType === 'Card') {
        return { children: { type: 'mixed' } };
      }
      return undefined;
    };

    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'button-text', resolveContract),
    ).toBe(false);
    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'button-empty', resolveContract),
    ).toBe(false);
    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'button-container', resolveContract),
    ).toBe(true);
    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'card-empty', resolveContract),
    ).toBe(true);
    expect(
      canSchemaNodeAcceptCanvasChildren(schema as PageSchema, 'card-legacy', resolveContract),
    ).toBe(true);
    expect(
      resolveCanvasDropPosition(
        schema as PageSchema,
        {
          placement: 'inside',
          targetNodeSchemaId: 'button-empty',
        },
        resolveContract,
      ),
    ).toBeUndefined();
  });

  it('复制节点时会为整棵子树刷新 id', () => {
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(
      '11111111-1111-1111-1111-111111111111',
    );

    const cloned = cloneSchemaNodeWithFreshIds({
      id: 'card-1',
      component: 'Card',
      children: [
        {
          id: 'input-1',
          component: 'Input',
        },
      ],
    } as SchemaNode);

    expect(cloned.id).toBe('card-11111111');
    expect((cloned.children as SchemaNode[])?.[0]?.id).toBe('input-11111111');
  });

  it('会解析 body 和 children 数组位置', () => {
    expect(getTreeArrayPosition('body.2')).toEqual({ index: 2 });
    expect(getTreeArrayPosition('body.0.children.1')).toEqual({
      targetParentTreeId: 'body.0',
      index: 1,
    });
  });

  it('会根据插入位置生成新节点 treeId', () => {
    expect(getInsertedNodeTreeId({ index: 1 })).toBe('body.1');
    expect(getInsertedNodeTreeId({ parentTreeId: 'dialogs', index: 0 })).toBe('dialogs.0');
    expect(getInsertedNodeTreeId({ parentTreeId: 'body.0', index: 2 })).toBe('body.0.children.2');
  });

  it('唯一根 Container 存在时会把 root 落点解析到根容器 children', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'root-container',
          component: 'Container',
          children: [
            {
              id: 'title-1',
              component: 'Typography.Title',
            },
          ],
        },
      ],
    };

    expect(
      resolveCanvasDropPosition(schema as PageSchema, { placement: 'root' }, () => undefined),
    ).toEqual({
      parentTreeId: 'body.0',
      index: 1,
    });
  });

  it('唯一根 Container 页面会识别根容器 children 和透明布局内节点为画布根层级', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'root-container',
          component: 'Container',
          children: [
            {
              id: 'title-1',
              component: 'Typography.Title',
            },
            {
              id: 'toolbar',
              component: 'Space',
              children: [
                {
                  id: 'button-1',
                  component: 'Button',
                },
              ],
            },
            {
              id: 'card-1',
              component: 'Card',
              children: [
                {
                  id: 'button-2',
                  component: 'Button',
                },
              ],
            },
          ],
        },
      ],
    };

    expect(isCanvasRootLevelTreeId(schema as PageSchema, 'body.0')).toBe(true);
    expect(isCanvasRootLevelTreeId(schema as PageSchema, 'body.0.children.0')).toBe(true);
    expect(isCanvasRootLevelTreeId(schema as PageSchema, 'body.0.children.1.children.0')).toBe(
      true,
    );
    expect(isCanvasRootLevelTreeId(schema as PageSchema, 'body.0.children.2.children.0')).toBe(
      false,
    );
  });

  it('多根 body 页面仍会把 root 落点解析到 body 末尾', () => {
    const schema = {
      id: 'page-1',
      body: [
        {
          id: 'title-1',
          component: 'Typography.Title',
        },
        {
          id: 'button-1',
          component: 'Button',
        },
      ],
    };

    expect(
      resolveCanvasDropPosition(schema as PageSchema, { placement: 'root' }, () => undefined),
    ).toEqual({ index: 2 });
  });
});
