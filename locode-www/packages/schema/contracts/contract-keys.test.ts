import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  builtinContracts,
  builtinContractMap,
  contractPropsToRecord,
  getContractPropEntries,
} from '../types';

/**
 * Snapshot 测试：锁定每个组件契约的 props/events/slots key 列表。
 * 任何契约字段增删都会导致 snapshot 失败，强制人工审查。
 */
describe('contract-keys snapshot', () => {
  for (const contract of builtinContracts) {
    it(`${contract.componentType} keys snapshot`, () => {
      const snapshot = {
        componentType: contract.componentType,
        category: contract.category,
        propKeys: getContractPropEntries(contract)
          .map((entry) => entry.key)
          .sort(),
        eventKeys: Object.keys(contract.events ?? {}).sort(),
        slotKeys: Object.keys(contract.slots ?? {}).sort(),
        childrenType: contract.children?.type ?? null,
      };
      expect(snapshot).toMatchSnapshot();
    });
  }

  it('total component count', () => {
    expect(builtinContracts.length).toMatchSnapshot();
  });

  it('contract map keys match contracts array', () => {
    const mapKeys = Object.keys(builtinContractMap).sort();
    const arrayKeys = builtinContracts.map((c) => c.componentType).sort();
    expect(mapKeys).toEqual(arrayKeys);
  });

  it('all contract prop keys are unique', () => {
    for (const contract of builtinContracts) {
      const propKeys = getContractPropEntries(contract).map((entry) => entry.key);
      expect(new Set(propKeys).size, `${contract.componentType} has duplicate prop keys`).toBe(
        propKeys.length,
      );
    }
  });

  it('contractPropsToRecord supports keyed lookup from ordered props', () => {
    const button = builtinContractMap.Button;
    const entries = getContractPropEntries(button);
    const props = contractPropsToRecord(button.props);

    expect(props.type).toBe(entries.find((entry) => entry.key === 'type')?.prop);
    expect(props.loading).toBe(entries.find((entry) => entry.key === 'loading')?.prop);
  });

  it('Descriptions.Item exposes editable mixed children for content binding', () => {
    const descriptionsItem = builtinContractMap['Descriptions.Item'];
    const props = contractPropsToRecord(descriptionsItem.props);

    expect(descriptionsItem.children).toMatchObject({
      type: 'mixed',
      description: '内容/绑定值',
    });
    expect(props.name).toMatchObject({
      setter: 'text',
      allowExpression: true,
    });
  });

  it('Descriptions contract exposes parent data and item setter groups', () => {
    const descriptions = builtinContractMap.Descriptions;
    const props = contractPropsToRecord(descriptions.props);

    expect(descriptions.setterGroups?.map((group) => group.key)).toEqual([
      'basic',
      'items',
      'visual',
      'advanced',
    ]);
    expect(descriptions.setterGroups?.find((group) => group.key === 'basic')?.defaultOpen).toBe(
      true,
    );
    expect(props.dataSource?.setterGroup).toBe('basic');
    expect(props.items?.setterGroup).toBe('items');
    expect(props.bordered?.setterGroup).toBe('visual');
    expect(props.column?.setterGroup).toBe('visual');
    expect(props.extra?.setterGroup).toBe('advanced');
  });

  it('FileUpload contract exposes backend upload defaults and grouped setters', () => {
    const fileUpload = builtinContractMap.FileUpload;
    const props = contractPropsToRecord(fileUpload.props);

    expect(fileUpload.runtimeType).toBe('locode.FileUpload');
    expect(fileUpload.setterGroups?.map((group) => group.key)).toEqual([
      'basic',
      'storage',
      'upload',
      'display',
      'advanced',
    ]);
    expect(props.folderPath).toMatchObject({ default: 'static', setterGroup: 'storage' });
    expect(props.libraryId).toMatchObject({ setterGroup: 'storage', allowExpression: true });
    expect(props.fileAccessMode).toMatchObject({
      enum: ['native', 'controlled'],
      default: 'native',
      setterGroup: 'storage',
    });
    expect(props.fileInfos).toMatchObject({
      type: 'array',
      allowExpression: true,
      dependsOn: { field: 'fileAccessMode', op: 'eq', value: 'controlled' },
    });
    expect(props.deleteOnRemove).toMatchObject({
      default: false,
      dependsOn: { field: 'fileAccessMode', op: 'eq', value: 'native' },
    });
    expect(fileUpload.events?.onDownload?.params).toEqual([{ name: 'file', type: 'UploadFile' }]);
    expect(props.uploadMode).toMatchObject({
      enum: ['whole', 'resumable'],
      default: 'whole',
      setterGroup: 'upload',
    });
    expect(props.listType).toMatchObject({
      enum: ['text', 'picture', 'picture-card'],
      default: 'text',
      setterGroup: 'display',
    });
  });

  it('system picker contracts expose code-based single and multiple values', () => {
    const userPicker = builtinContractMap.UserPicker;
    const unitPicker = builtinContractMap.UnitPicker;
    const dictionaryPicker = builtinContractMap.DictionaryPicker;
    const unitUserPicker = builtinContractMap.UnitUserPicker;
    const userProps = contractPropsToRecord(userPicker.props);
    const unitProps = contractPropsToRecord(unitPicker.props);

    expect(userPicker.runtimeType).toBe('locode.UserPicker');
    expect(unitPicker.runtimeType).toBe('locode.UnitPicker');
    expect(dictionaryPicker.runtimeType).toBe('locode.DictionaryPicker');
    expect(unitUserPicker.runtimeType).toBe('locode.UnitUserPicker');
    expect(userProps.mode).toMatchObject({ enum: ['multiple'], setterGroup: 'basic' });
    expect(unitProps.mode).toMatchObject({ enum: ['multiple'], setterGroup: 'basic' });
    expect(userProps.topUnit).toMatchObject({ allowExpression: true, setterGroup: 'advanced' });
    expect(unitProps.topUnit).toMatchObject({ allowExpression: true, setterGroup: 'advanced' });
    expect(userPicker.events?.onChange?.params[0]?.type).toBe('string | string[]');
    expect(unitPicker.events?.onChange?.params[0]?.type).toBe('string | string[]');
  });

  it('AgentBubble skill reference matches the authored props and built-in profile default', () => {
    const reference = readFileSync(
      new URL(
        '../../../skills/locode-page/references/components/other/agent-bubble.md',
        import.meta.url,
      ),
      'utf8',
    );
    const propsSection = reference.split('## Props')[1].split('## Events')[0];
    const documentedProps = [...propsSection.matchAll(/^- `([^`]+)`: /gm)].map((match) => match[1]);
    expect(documentedProps.sort()).toEqual(
      getContractPropEntries(builtinContractMap.AgentBubble)
        .map(({ key }) => key)
        .sort(),
    );
    expect(propsSection).toMatch(/`agentProfileId`: .*default=default/);
  });

  it('AgentBubble contract exposes profile-only agent settings', () => {
    const agentBubble = builtinContractMap.AgentBubble;
    const props = contractPropsToRecord(agentBubble.props);

    expect(agentBubble.runtimeType).toBe('locode.AgentBubble');
    expect(agentBubble.category).toBe('other');
    expect(agentBubble.children?.type).toBe('none');
    expect(agentBubble.setterGroups?.map((group) => group.key)).toEqual([
      'basic',
      'knowledge',
      'display',
      'upload',
      'sidebar',
      'messages',
      'input',
    ]);
    expect(props.agentProfileId).toMatchObject({
      type: 'string',
      required: true,
      default: 'default',
      setterGroup: 'basic',
    });
    expect(props.modelSelection).toMatchObject({
      type: 'string',
      setterGroup: 'basic',
      setter: {
        type: 'commandEnum',
        commandId: 'locode.agent.listRuntimeModelOptions',
      },
    });
    expect(props.knowledgeBaseId).toMatchObject({
      type: 'string',
      setterGroup: 'knowledge',
      setter: {
        type: 'commandEnum',
        commandId: 'locode.agent.listKnowledgeBaseOptions',
      },
    });
    expect(props.knowledgeFileIds).toMatchObject({
      type: 'array',
      setterGroup: 'knowledge',
    });
    expect(props.toolSetId).toBeUndefined();
    expect(props.displayMode).toMatchObject({
      enum: ['floating', 'inline'],
      default: 'floating',
      setterGroup: 'display',
    });
    expect(props.allowUpload).toMatchObject({ default: true, setterGroup: 'upload' });
    expect(props.maxFiles).toMatchObject({
      default: 5,
      setterGroup: 'upload',
      dependsOn: { field: 'allowUpload', value: true },
    });
    expect(props.attachmentDisplay).toMatchObject({ default: 'compact', setterGroup: 'upload' });
    expect(props.showConversationList).toMatchObject({ default: true, setterGroup: 'sidebar' });
    expect(props.submitType).toMatchObject({ default: 'enter', setterGroup: 'input' });
    expect(props.placeholder.default).toBeUndefined();
    expect(props.fillContainer).toMatchObject({
      default: false,
      setterGroup: 'display',
      dependsOn: { field: 'displayMode', value: 'inline' },
    });
    expect(props.defaultConversationListCollapsed.dependsOn).toEqual({
      all: [
        { field: 'showConversationList', value: true },
        { field: 'conversationListCollapsible', value: true },
      ],
    });
    expect(props.systemPrompt).toBeUndefined();
    expect(props.mcpServers).toBeUndefined();
    expect(props.toolAllowlist).toBeUndefined();
  });

  it('WorkflowInstanceGraph exposes read-only graph data and display settings', () => {
    const graph = builtinContractMap.WorkflowInstanceGraph;
    const props = contractPropsToRecord(graph.props);

    expect(graph.runtimeType).toBe('locode.WorkflowInstanceGraph');
    expect(graph.category).toBe('data-display');
    expect(graph.children?.type).toBe('none');
    expect(props.data).toMatchObject({ type: 'any', setterGroup: 'data' });
    expect(props.flowInstId).toMatchObject({ type: 'string', setterGroup: 'data' });
    expect(props.flowCode).toMatchObject({ type: 'string', setterGroup: 'data' });
    expect(props.height).toMatchObject({ default: 520, setterGroup: 'display' });
    expect(props.fitView).toMatchObject({ default: true, setterGroup: 'display' });
    expect(props.showMinimap).toMatchObject({ default: false, setterGroup: 'display' });
    expect(props.showLegend).toMatchObject({ default: true, setterGroup: 'display' });
  });

  it('Table contract exposes setter groups for the grouped setter panel', () => {
    const table = builtinContractMap.Table;
    const props = contractPropsToRecord(table.props);

    expect(table.setterGroups?.map((group) => group.key)).toEqual([
      'basic',
      'columns',
      'pagination',
      'rowSelection',
      'visual',
      'sortingScroll',
      'advanced',
    ]);
    expect(table.setterGroups?.find((group) => group.key === 'basic')?.defaultOpen).toBe(true);
    expect(table.setterGroups?.find((group) => group.key === 'columns')?.defaultOpen).not.toBe(
      true,
    );
    expect(props.dataSource?.setterGroup).toBe('basic');
    expect(props.loading?.setterGroup).toBe('basic');
    expect(props.columns?.setterGroup).toBe('columns');
    expect(props.pagination?.setterGroup).toBe('pagination');
    expect(props.rowSelection?.setterGroup).toBe('rowSelection');
    expect(props.bordered?.setterGroup).toBe('visual');
    expect(props.scroll?.setterGroup).toBe('sortingScroll');
    expect(props.sticky?.setterGroup).toBe('advanced');
    expect(props.expandable?.setterGroup).toBe('advanced');

    for (const propName of ['scroll', 'sticky', 'expandable', 'pagination', 'rowSelection']) {
      const setter = props[propName]?.setter;
      expect(typeof setter, `Table.${propName} should use object setter config`).toBe('object');
      expect((setter as { inlineAdvanced?: boolean }).inlineAdvanced).toBe(true);
    }
    expect((props.pagination?.setter as { toggleOffValue?: unknown }).toggleOffValue).toBe(false);
    expect((props.rowSelection?.setter as { toggleOffValue?: unknown }).toggleOffValue).toBeNull();
  });

  it('Table visible setter props include descriptions for help tooltips', () => {
    const tableProps = contractPropsToRecord(builtinContractMap.Table.props);
    const setterProps = [
      'rowKey',
      'dataSource',
      'columns',
      'loading',
      'bordered',
      'size',
      'showHeader',
      'rowHoverable',
      'tableLayout',
      'virtual',
      'sortDirections',
      'showSorterTooltip',
      'scroll',
      'sticky',
      'expandable',
      'pagination',
      'rowSelection',
      'classNames',
      'styles',
      'locale',
      'components',
      'title',
      'footer',
      'summary',
      'rowClassName',
      'getPopupContainer',
      'editable',
    ];

    for (const propName of setterProps) {
      expect(
        tableProps[propName]?.description,
        `Table.${propName} should have a help description`,
      ).toBeTruthy();
    }
  });
});
