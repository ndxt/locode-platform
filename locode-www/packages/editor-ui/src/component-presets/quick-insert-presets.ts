import type { ComponentContract, PageSchema } from '@shenbi/schema';
import {
  applyFormQuickInsertPreset,
  type FormQuickInsertApplyResult,
  type FormQuickInsertConfig,
} from './form-quick-insert';
import {
  applyModelQuickInsertPreset,
  type ModelQuickInsertApplyResult,
  type ModelQuickInsertConfig,
} from './model-quick-insert';
import {
  applyTableQuickInsertPreset,
  type TableQuickInsertApplyResult,
  type TableQuickInsertConfig,
} from './table-quick-insert';

export type ComponentQuickInsertPresetPanelMode = 'table-config' | 'form-config' | 'model-config';

export interface TableQuickInsertPresetRequest {
  componentType: 'Table';
  table: TableQuickInsertConfig;
}

export interface FormQuickInsertPresetRequest {
  componentType: 'Form';
  form: FormQuickInsertConfig;
}

export interface ModelQuickInsertPresetRequest {
  componentType: 'Model';
  model: ModelQuickInsertConfig;
}

export type ComponentQuickInsertPresetRequest =
  | TableQuickInsertPresetRequest
  | FormQuickInsertPresetRequest
  | ModelQuickInsertPresetRequest;

export interface ComponentQuickInsertPresetApplyContext {
  contract: ComponentContract;
  insertPosition: {
    parentTreeId?: string | undefined;
    index: number;
  };
}

export interface ComponentQuickInsertPresetApplyResult {
  schema: PageSchema;
  nodeId?: string | undefined;
}

interface ComponentQuickInsertPresetDefinition<TRequest extends ComponentQuickInsertPresetRequest> {
  componentType: TRequest['componentType'];
  panelMode: ComponentQuickInsertPresetPanelMode;
  apply: (
    pageSchema: PageSchema,
    request: TRequest,
    context: ComponentQuickInsertPresetApplyContext,
  ) => ComponentQuickInsertPresetApplyResult;
}

const tableQuickInsertPreset: ComponentQuickInsertPresetDefinition<TableQuickInsertPresetRequest> =
  {
    componentType: 'Table',
    panelMode: 'table-config',
    apply: (pageSchema, request, context): TableQuickInsertApplyResult =>
      applyTableQuickInsertPreset(pageSchema, {
        contract: context.contract,
        insertPosition: context.insertPosition,
        metadataSchema: request.table.metadataSchema,
        selectedFieldKeys: request.table.selectedFieldKeys,
        rowKey: request.table.rowKey,
      }),
  };

const formQuickInsertPreset: ComponentQuickInsertPresetDefinition<FormQuickInsertPresetRequest> = {
  componentType: 'Form',
  panelMode: 'form-config',
  apply: (pageSchema, request, context): FormQuickInsertApplyResult =>
    applyFormQuickInsertPreset(pageSchema, {
      contract: context.contract,
      insertPosition: context.insertPosition,
      metadataSchema: request.form.metadataSchema,
      selectedFieldKeys: request.form.selectedFieldKeys,
    }),
};

const modelQuickInsertPreset: ComponentQuickInsertPresetDefinition<ModelQuickInsertPresetRequest> =
  {
    componentType: 'Model',
    panelMode: 'model-config',
    apply: (pageSchema, request, context): ModelQuickInsertApplyResult =>
      applyModelQuickInsertPreset(pageSchema, {
        contract: context.contract,
        insertPosition: context.insertPosition,
        fileId: request.model.fileId,
        pageLabel: request.model.pageLabel,
        targetPageSchema: request.model.targetPageSchema,
      }),
  };

const COMPONENT_QUICK_INSERT_PRESETS = [
  tableQuickInsertPreset,
  formQuickInsertPreset,
  modelQuickInsertPreset,
] as const;

export function getComponentQuickInsertPreset(
  componentType: string,
): ComponentQuickInsertPresetDefinition<ComponentQuickInsertPresetRequest> | undefined {
  return COMPONENT_QUICK_INSERT_PRESETS.find((preset) => preset.componentType === componentType) as
    | ComponentQuickInsertPresetDefinition<ComponentQuickInsertPresetRequest>
    | undefined;
}

export function getComponentQuickInsertPresetPanelMode(
  componentType: string,
): ComponentQuickInsertPresetPanelMode | undefined {
  return getComponentQuickInsertPreset(componentType)?.panelMode;
}

export function applyComponentQuickInsertPreset(
  pageSchema: PageSchema,
  request: ComponentQuickInsertPresetRequest,
  context: ComponentQuickInsertPresetApplyContext,
): ComponentQuickInsertPresetApplyResult | undefined {
  return getComponentQuickInsertPreset(request.componentType)?.apply(pageSchema, request, context);
}
