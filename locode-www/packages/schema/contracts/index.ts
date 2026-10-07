import {
  applicationOutletContract,
  applicationMenuContract,
  applicationUserMenuContract,
  applicationImEntryContract,
  applicationLoginFormContract,
} from './page/other/application-pages';
import type { ComponentContract } from '../types/contract';
export * from './contract-display';

function pascalToCamelCase(value: string): string {
  return value
    .replace(/^[A-Z]+(?=[A-Z][a-z]|[0-9]|$)/, (match) => match.toLowerCase())
    .replace(/^[A-Z]/, (match) => match.toLowerCase());
}

function upperCaseFirst(value: string): string {
  return value.length > 0 ? `${value.charAt(0).toUpperCase()}${value.slice(1)}` : value;
}

function toComponentDisplayNameKey(componentType: string): string {
  const [firstSegment = '', ...restSegments] = componentType.split('.');
  const normalized = [
    pascalToCamelCase(firstSegment),
    ...restSegments.map((segment) => upperCaseFirst(pascalToCamelCase(segment))),
  ].join('');

  return `componentName.${normalized}`;
}

function withDisplayNameKey(contract: ComponentContract): ComponentContract {
  return {
    ...contract,
    displayNameKey: contract.displayNameKey ?? toComponentDisplayNameKey(contract.componentType),
  };
}

// ================== Layout ==================
import {
  layoutContract,
  layoutHeaderContract,
  layoutContentContract,
  layoutFooterContract,
  layoutSiderContract,
} from './page/layout';
import { containerContract } from './page/layout';
import { modelContract } from './page/layout';

import { rowContract, colContract } from './page/layout';

import { spaceContract, spaceCompactContract } from './page/layout';

import {
  dividerContract,
  flexContract,
  masonryContract,
  splitterContract,
  splitterPanelContract,
} from './page/layout';

// ================== General ==================
import { buttonContract } from './page/general';
import { iconContract } from './page/general';

import {
  floatButtonContract,
  floatButtonGroupContract,
  floatButtonBackTopContract,
} from './page/general';

import {
  typographyTextContract,
  typographyTitleContract,
  typographyParagraphContract,
} from './page/general';

// ================== Navigation ==================
import { tabsContract, tabPaneContract } from './page/navigation';

import {
  anchorContract,
  breadcrumbContract,
  dropdownContract,
  menuContract,
  paginationContract,
  stepsContract,
} from './page/navigation';

// ================== Data Entry ==================
import { inputContract } from './page/data-entry';
import { selectContract } from './page/data-entry';
import { formContract } from './page/data-entry';
import { formItemContract } from './page/data-entry';

import {
  autoCompleteContract,
  cascaderContract,
  checkboxContract,
  checkboxGroupContract,
  colorPickerContract,
} from './page/data-entry';

import {
  datePickerContract,
  rangePickerContract,
  timePickerContract,
  inputNumberContract,
} from './page/data-entry';

import {
  radioContract,
  radioGroupContract,
  rateContract,
  sliderContract,
  switchContract,
  mentionsContract,
} from './page/data-entry';

import {
  transferContract,
  treeSelectContract,
  fileUploadContract,
  dictionaryPickerContract,
  userPickerContract,
  unitPickerContract,
  unitUserPickerContract,
  uploadContract,
  uploadDraggerContract,
} from './page/data-entry';

// ================== Data Display ==================
import { cardContract } from './page/data-display';
import { tableContract } from './page/data-display';
import { treeContract, treeNodeContract, directoryTreeContract } from './page/data-display';
import { descriptionsContract, descriptionsItemContract } from './page/data-display';

import {
  avatarContract,
  avatarGroupContract,
  badgeContract,
  badgeRibbonContract,
  calendarContract,
  carouselContract,
  collapseContract,
  collapsePanelContract,
  emptyContract,
} from './page/data-display';

import {
  imageContract,
  imagePreviewGroupContract,
  popoverContract,
  qrCodeContract,
  segmentedContract,
  statisticContract,
  statisticCountdownContract,
  tagContract,
  checkableTagContract,
  timelineContract,
  timelineItemContract,
  tooltipContract,
  tourContract,
  workflowInstanceGraphContract,
} from './page/data-display';

// ================== Feedback ==================
import { modalContract } from './page/feedback';
import { drawerContract } from './page/feedback';

import {
  alertContract,
  popconfirmContract,
  progressContract,
  resultContract,
  skeletonContract,
  skeletonButtonContract,
  skeletonInputContract,
  skeletonImageContract,
  spinContract,
  watermarkContract,
} from './page/feedback';

// ================== Other ==================
import {
  affixContract,
  appContract,
  configProviderContract,
  backTopContract,
  agentBubbleContract,
} from './page/other';

// ================== Charts ==================
import {
  chartLineContract,
  chartColumnContract,
  chartBarContract,
  chartAreaContract,
  chartPieContract,
  chartGaugeContract,
} from './page/charts';

// ================== Re-exports ==================
export * from './page';

// ================== Mobile ==================
import { mobileContracts } from './mobile';
export * from './mobile';

// ================== Gateway ==================
export * from './gateway';

// ================== Action Contracts ==================
export * from './action-contracts';

// ================== All Built-in Contracts ==================
export const builtinContracts: ComponentContract[] = [
  // Layout
  layoutContract,
  layoutHeaderContract,
  layoutContentContract,
  layoutFooterContract,
  layoutSiderContract,
  containerContract,
  modelContract,
  rowContract,
  colContract,
  spaceContract,
  spaceCompactContract,
  dividerContract,
  flexContract,
  masonryContract,
  splitterContract,
  splitterPanelContract,

  // General
  buttonContract,
  iconContract,
  floatButtonContract,
  floatButtonGroupContract,
  floatButtonBackTopContract,
  typographyTextContract,
  typographyTitleContract,
  typographyParagraphContract,

  // Navigation
  tabsContract,
  tabPaneContract,
  anchorContract,
  breadcrumbContract,
  dropdownContract,
  menuContract,
  paginationContract,
  stepsContract,

  // Data Entry
  inputContract,
  selectContract,
  formContract,
  formItemContract,
  autoCompleteContract,
  cascaderContract,
  checkboxContract,
  checkboxGroupContract,
  colorPickerContract,
  datePickerContract,
  rangePickerContract,
  timePickerContract,
  inputNumberContract,
  radioContract,
  radioGroupContract,
  rateContract,
  sliderContract,
  switchContract,
  mentionsContract,
  transferContract,
  treeSelectContract,
  fileUploadContract,
  dictionaryPickerContract,
  userPickerContract,
  unitPickerContract,
  unitUserPickerContract,
  uploadContract,
  uploadDraggerContract,

  // Data Display
  cardContract,
  tableContract,
  treeContract,
  treeNodeContract,
  directoryTreeContract,
  descriptionsContract,
  descriptionsItemContract,
  avatarContract,
  avatarGroupContract,
  badgeContract,
  badgeRibbonContract,
  calendarContract,
  carouselContract,
  collapseContract,
  collapsePanelContract,
  emptyContract,
  imageContract,
  imagePreviewGroupContract,
  popoverContract,
  qrCodeContract,
  segmentedContract,
  statisticContract,
  statisticCountdownContract,
  tagContract,
  checkableTagContract,
  timelineContract,
  timelineItemContract,
  tooltipContract,
  tourContract,
  workflowInstanceGraphContract,

  // Feedback
  modalContract,
  drawerContract,
  alertContract,
  popconfirmContract,
  progressContract,
  resultContract,
  skeletonContract,
  skeletonButtonContract,
  skeletonInputContract,
  skeletonImageContract,
  spinContract,
  watermarkContract,

  // Other
  applicationOutletContract,
  applicationMenuContract,
  applicationUserMenuContract,
  applicationImEntryContract,
  applicationLoginFormContract,
  affixContract,
  appContract,
  configProviderContract,
  backTopContract,
  agentBubbleContract,

  // Charts
  chartLineContract,
  chartColumnContract,
  chartBarContract,
  chartAreaContract,
  chartPieContract,
  chartGaugeContract,
].map(withDisplayNameKey);

// Contract map for quick lookup
export const builtinContractMap: Record<string, ComponentContract> = Object.fromEntries(
  builtinContracts.map((contract) => [contract.componentType, contract]),
);

export const mobileBuiltinContracts: ComponentContract[] = mobileContracts.map(withDisplayNameKey);

export const mobileBuiltinContractMap: Record<string, ComponentContract> = Object.fromEntries(
  mobileBuiltinContracts.map((contract) => [contract.componentType, contract]),
);

export type BuiltinContractSurface = 'page' | 'mobile';

// Helper function to get contract by component type
export function getBuiltinContract(componentType: string): ComponentContract | undefined {
  return builtinContractMap[componentType];
}

export function getMobileBuiltinContract(componentType: string): ComponentContract | undefined {
  return mobileBuiltinContractMap[componentType];
}

export function getBuiltinContractsForSurface(
  surface: BuiltinContractSurface,
): ComponentContract[] {
  return surface === 'mobile' ? mobileBuiltinContracts : builtinContracts;
}

export function getBuiltinContractForSurface(
  surface: BuiltinContractSurface,
  componentType: string,
): ComponentContract | undefined {
  return surface === 'mobile'
    ? getMobileBuiltinContract(componentType)
    : getBuiltinContract(componentType);
}
