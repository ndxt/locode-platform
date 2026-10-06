import { describe, expect, it } from 'vitest';
import type { ComponentContract } from '../types/contract';
import type { ActionContract } from '../types/action-contract';
import {
  collectActionPresentationTexts,
  collectContractPresentationTexts,
  createContractPresentationResolver,
  type ContractDisplayResources,
} from './contract-display';

const source: ComponentContract = {
  componentType: 'Example',
  runtimeType: 'engine.Example',
  version: '1.0.0',
  category: 'data-entry',
  description: '平台说明',
  props: [
    {
      key: 'value',
      prop: {
        type: 'enum',
        description: '配置说明',
        default: { title: '用户默认正文' },
        enum: [{ value: 'O', label: '未关闭', groupLabel: '状态' }],
        dependsOn: { field: 'enabled', value: '中文条件值' },
        setter: {
          type: 'objectList',
          placeholder: '编辑值',
          rowTemplate: { title: '生成的业务正文' },
          columns: [
            {
              key: 'title',
              label: '名称',
              prop: { type: 'string', description: '名称说明', default: '默认名称' },
            },
          ],
        },
      },
    },
  ],
  setterGroups: [{ key: 'basic', label: '基础', category: 'data', defaultOpen: true }],
  children: { type: 'text', description: '正文说明', default: '保存正文' },
  events: {
    onChange: {
      description: '变更事件',
      params: [{ name: 'value', type: 'string', description: '事件参数' }],
    },
  },
  ports: { inputs: [{ id: 'in', label: '输入', dataType: 'string', description: '输入说明' }] },
};

function freeze(value: unknown) {
  if (!value || typeof value !== 'object') return;
  Object.freeze(value);
  Object.values(value).forEach(freeze);
}

describe('contract display boundaries', () => {
  it('translates registered presentation paths and preserves every technical/default value', () => {
    freeze(source);
    const original = JSON.stringify(source);
    const texts = collectContractPresentationTexts(source);
    expect(texts).toMatchObject({
      'props/value/description': '配置说明',
      'props/value/enum/string:"O"/label': '未关闭',
      'props/value/setter/columns/title/prop/description': '名称说明',
      'ports/inputs/in/label': '输入',
    });
    expect(Object.values(texts)).not.toContain('用户默认正文');
    expect(Object.values(texts)).not.toContain('生成的业务正文');
    const resources: ContractDisplayResources = {
      'zh-CN': { 'page/Example': texts },
      'en-US': {
        'page/Example': Object.fromEntries(
          Object.entries(texts).map(([key]) => [key, `English ${key}`]),
        ),
      },
    };
    const resolver = createContractPresentationResolver(resources);
    const display = resolver.component(source, 'en-US');
    expect(display).not.toBe(source);
    expect(display.description).toBe('English description');
    expect(display.props![0]!.prop.description).toBe('English props/value/description');
    expect(display.props![0]!.prop.default).toBe(source.props![0]!.prop.default);
    expect(display.props![0]!.prop.dependsOn).toBe(source.props![0]!.prop.dependsOn);
    expect(display.props![0]!.prop.enum![0]).toMatchObject({
      value: 'O',
      label: 'English props/value/enum/string:"O"/label',
    });
    expect(display.children!.default).toBe('保存正文');
    expect((display.props![0]!.prop.setter as { rowTemplate: unknown }).rowTemplate).toBe(
      (source.props![0]!.prop.setter as { rowTemplate: unknown }).rowTemplate,
    );
    expect(display.runtimeType).toBe(source.runtimeType);
    expect(display.category).toBe(source.category);
    expect(JSON.stringify(source)).toBe(original);
    expect(resolver.component(display, 'zh-CN').description).toBe(display.description);
    expect(JSON.stringify(resolver.component(source, 'zh-CN'))).toBe(original);
  });

  it('does not translate custom descriptions by text coincidence or a colliding domain ID', () => {
    const texts = collectContractPresentationTexts(source);
    const resolver = createContractPresentationResolver({
      'zh-CN': { 'page/Example': texts },
      'en-US': { 'page/Example': { description: 'Platform help' } },
    });
    expect(resolver.component(source, 'en-US', 'mobile')).toBe(source);
    expect(
      resolver.component({ ...source, componentType: 'UserWidget' }, 'en-US').description,
    ).toBe('平台说明');
    expect(resolver.component({ ...source, description: '用户说明' }, 'en-US').description).toBe(
      '用户说明',
    );
    expect(resolver.text('page/Example', 'description', 'en-US', '用户说明')).toBe('用户说明');
  });

  it('keeps action AI descriptions and business templates separate from display fields', () => {
    const contract: ActionContract = {
      type: 'example',
      displayName: '动作名称',
      displayNameEn: 'AI name',
      description: '展示说明',
      descriptionEn: 'AI explanation',
      group: 'state',
      icon: 'Code',
      color: '#123',
      params: {
        message: {
          name: 'message',
          type: 'string',
          description: '消息说明',
          descriptionEn: 'AI message',
          default: '原始业务消息',
        },
      },
      defaultTemplate: { type: 'example', message: '原始业务消息' },
      subChains: [{ name: 'then', description: '后续步骤', descriptionEn: 'AI chain' }],
    };
    freeze(contract);
    const resolver = createContractPresentationResolver({
      'zh-CN': { 'action/example': collectActionPresentationTexts(contract) },
      'en-US': {
        'action/example': {
          displayName: 'Example action',
          description: 'Display explanation',
          'params/message/description': 'Message help',
          'subChains/then/description': 'Next steps',
        },
      },
    });
    const display = resolver.action(contract, 'en-US');
    expect(display.displayName).toBe('Example action');
    expect(display.params.message?.description).toBe('Message help');
    expect(display.descriptionEn).toBe('AI explanation');
    expect(display.params.message?.descriptionEn).toBe('AI message');
    expect(display.params.message?.default).toBe('原始业务消息');
    expect(display.defaultTemplate).toBe(contract.defaultTemplate);
    expect(display.subChains?.[0]?.name).toBe('then');
  });
});
