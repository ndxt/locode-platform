import { describe, expect, it } from 'vitest';
import { compileAssistantPageActions } from '../types/assistant-page';
import { validatePage } from './page';
import type { PageSchema } from '../types/page';

function example(): PageSchema {
  return {
    body: { component: 'Form', id: 'filters', children: [] },
    state: { rows: { default: [] } },
    paramsSchema: { term: { kind: 'string' } },
    methods: {
      read: {
        params: ['term'],
        body: [
          {
            type: 'callGateway',
            method: 'GET',
            gatewayFileId: 'entries',
            params: { q: '{{ params.term }}' },
            onSuccess: [{ type: 'setState', key: 'rows', value: '{{ response.items }}' }],
          },
        ],
      },
    },
    assistantActions: {
      search: {
        label: 'Search',
        effect: 'query',
        inputs: ['term'],
        method: 'read',
        formRef: 'filters',
        result: { apiId: 'entries', path: ['total'], label: 'Total', unit: 'units' },
      },
    },
  };
}

describe('published assistant query actions', () => {
  it('projects only static query bindings and bounded response paths', () => {
    expect(compileAssistantPageActions(example()).search?.gateways).toEqual([
      {
        gatewayFileId: 'entries',
        bindings: { q: 'term' },
        assignments: [{ key: 'rows', path: ['items'] }],
      },
    ]);
    expect(compileAssistantPageActions({ body: { component: 'Container' } })).toEqual({});
  });

  it('keeps nested modules and ordinary events available on pages without assistant actions', () => {
    const page = example();
    delete page.assistantActions;
    page.dialogs = [{ component: 'Modal', children: [{ component: 'Model' }] }];
    page.templates = { input: { component: 'Input', events: { onFocus: [] } } };
    expect(compileAssistantPageActions(page)).toEqual({});
    expect(validatePage(page, 'page').map((i) => i.code)).not.toContain(
      'page.assistantActionInvalid',
    );
  });

  it('allows direct button click and form submission at all render positions', () => {
    const page = example();
    const chain = [{ type: 'callMethod' as const, name: 'read' }];
    page.body = {
      component: 'Form',
      id: 'filters',
      events: { onFinish: chain },
      eventMeta: { onFinish: { enabled: true } },
      props: { extra: { component: 'Button', props: { onClick: chain } } },
      slots: { footer: { component: 'Button', events: { onClick: chain } } },
    };
    page.templates = { form: { component: 'Form', props: { onFinish: chain } } };
    expect(compileAssistantPageActions(page)).toHaveProperty('search');
  });

  it.each([
    ['an automatic focus event', { component: 'Input', events: { onFocus: [] } }],
    ['a nested callback', { component: 'Button', props: { menu: { onClick: [] } } }],
    ['a dialog afterOpenChange prop', { component: 'Modal', props: { afterOpenChange: [] } }],
    [
      'a declarative load function',
      { component: 'List', props: { loadMore: '{{ state.handler }}' } },
    ],
    ['a callback ref', { component: 'Input', props: { ref: '{{ state.handler }}' } }],
    ['a dotted handler', { component: 'Button', events: { 'menu.onClick': [] } }],
    [
      'a dynamically supplied event chain',
      { component: 'Button', props: { onClick: '{{ state.handler }}' } },
    ],
    [
      'an expression in place of props',
      { component: 'Button', props: { __type: 'JSExpression', value: 'state.props' } },
    ],
    [
      'a JavaScript callback',
      {
        component: 'Table',
        props: { columns: [{ render: { type: 'JSFunction', body: 'return 1' } }] },
      },
    ],
    ['a dynamically supplied event map', { component: 'Form', events: '{{ state.events }}' }],
  ])('refuses %s in renderable descendants', (_name, node) => {
    const page = example();
    (page as any).dialogs = [{ component: 'Modal', props: { title: node } }];
    expect(() => compileAssistantPageActions(page)).toThrow('/assistantActions');
  });

  it.each([
    [
      'a nested callback',
      (page: any) => {
        page.methods.read.body[0].onError = [{ type: 'openUrl' }];
      },
    ],
    [
      'a JS expression',
      (page: any) => {
        page.methods.read.body[0].params.q = '{{ callOtherMethod() }}';
      },
    ],
    [
      'a dynamic target',
      (page: any) => {
        page.methods.read.body[0].gatewayFileId = '{{ state.id }}';
      },
    ],
    [
      'an unsafe assignment',
      (page: any) => {
        page.methods.read.body[0].onSuccess[0].value = '{{ response.constructor }}';
      },
    ],
    [
      'private state',
      (page: any) => {
        page.state.__permissions = { default: [] };
        page.methods.read.body[0].onSuccess[0].key = '__permissions';
      },
    ],
    [
      'a write',
      (page: any) => {
        page.methods.read.body[0].method = 'PUT';
      },
    ],
    [
      'a watcher',
      (page: any) => {
        page.watchers = [{ watch: 'rows', handler: [] }];
      },
    ],
    [
      'a reactive data source',
      (page: any) => {
        page.dataSources = { extra: { api: { url: '/other' }, deps: ['rows'] } };
      },
    ],
    [
      'a conditional nested page in a slot',
      (page: any) => {
        page.body.slots = { extra: [{ component: 'Model', if: '{{ state.show }}' }] };
      },
    ],
    [
      'a nested page inside a dialog prop',
      (page: any) => {
        page.dialogs = [{ component: 'Modal', props: { title: { component: 'Model' } } }];
      },
    ],
    [
      'a nested page in a reusable template',
      (page: any) => {
        page.templates = { cell: { component: 'Model' } };
      },
    ],
    [
      'an unbound result',
      (page: any) => {
        page.assistantActions.search.result.apiId = 'other';
      },
    ],
    [
      'a missing form',
      (page: any) => {
        page.assistantActions.search.formRef = 'offscreen';
      },
    ],
  ])('rejects %s before either publishing or executing', (_name, mutate) => {
    const page = example();
    mutate(page);
    expect(validatePage(page, 'page').map((i) => i.code)).toContain('page.assistantActionInvalid');
    expect(() => compileAssistantPageActions(page)).toThrow('/assistantActions');
  });
});
