import type { DocType } from '@shenbi/editor-core';
import {
  getBuiltinContractForSurface,
  getBuiltinContractsForSurface,
  type BuiltinContractSurface,
  type ComponentContract,
} from '@shenbi/schema';
import type { AppMode } from './preview-types';

export function resolvePreviewComponentContractSurface(
  appMode: AppMode,
  activeDocType: DocType | string | undefined,
): BuiltinContractSurface {
  return appMode === 'shell' && activeDocType === 'mobile' ? 'mobile' : 'page';
}

export function resolvePreviewComponentContracts(
  appMode: AppMode,
  activeDocType: DocType | string | undefined,
): ComponentContract[] {
  return getBuiltinContractsForSurface(
    resolvePreviewComponentContractSurface(appMode, activeDocType),
  );
}

export function resolvePreviewComponentContract(
  appMode: AppMode,
  activeDocType: DocType | string | undefined,
  componentType: string,
): ComponentContract | undefined {
  return getBuiltinContractForSurface(
    resolvePreviewComponentContractSurface(appMode, activeDocType),
    componentType,
  );
}
