import type { ComponentContract } from '../../../types/contract';
import {
  mobileAvatarContract,
  mobileCardContract,
  mobileEllipsisContract,
  mobileFooterContract,
  mobileImageContract,
  mobilePageIndicatorContract,
  mobileSegmentedContract,
  mobileStepsContract,
  mobileStepsStepContract,
  mobileTagContract,
  mobileWaterMarkContract,
} from './basic';
import {
  mobileCollapseContract,
  mobileCollapsePanelContract,
  mobileFloatingPanelContract,
  mobileImageViewerContract,
  mobileImageViewerMultiContract,
  mobileInfiniteScrollContract,
  mobileListContract,
  mobileListItemContract,
  mobileSwiperContract,
  mobileSwiperItemContract,
} from './interactive';

export * from './basic';
export * from './interactive';

export const mobileDataDisplayContracts: ComponentContract[] = [
  mobileAvatarContract,
  mobileCardContract,
  mobileCollapseContract,
  mobileCollapsePanelContract,
  mobileEllipsisContract,
  mobileFloatingPanelContract,
  mobileImageContract,
  mobileImageViewerContract,
  mobileImageViewerMultiContract,
  mobileInfiniteScrollContract,
  mobileListContract,
  mobileListItemContract,
  mobilePageIndicatorContract,
  mobileSegmentedContract,
  mobileStepsContract,
  mobileStepsStepContract,
  mobileSwiperContract,
  mobileSwiperItemContract,
  mobileTagContract,
  mobileWaterMarkContract,
  mobileFooterContract,
];
