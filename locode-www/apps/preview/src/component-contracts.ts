import type { FileType } from '@shenbi/editor-core';
import {
  getBuiltinContractForSurface,
  getBuiltinContractsForSurface,
  type BuiltinContractSurface,
  type ComponentContract,
} from '@shenbi/schema';
import type { AppMode } from './preview-types';

export function resolvePreviewComponentContractSurface(
  appMode: AppMode,
  activeFileType: FileType | string | undefined,
): BuiltinContractSurface {
  return appMode === 'shell' && activeFileType === 'mobile' ? 'mobile' : 'page';
}

export function resolvePreviewComponentContracts(
  appMode: AppMode,
  activeFileType: FileType | string | undefined,
): ComponentContract[] {
  return getBuiltinContractsForSurface(
    resolvePreviewComponentContractSurface(appMode, activeFileType),
  );
}

export function resolvePreviewComponentContract(
  appMode: AppMode,
  activeFileType: FileType | string | undefined,
  componentType: string,
): ComponentContract | undefined {
  return getBuiltinContractForSurface(
    resolvePreviewComponentContractSurface(appMode, activeFileType),
    componentType,
  );
}
