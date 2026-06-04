import type { ComponentContract } from '../../../types/contract';
import { mobileCapsuleTabsContract, mobileCapsuleTabsTabContract } from './capsule-tabs';
import { mobileIndexBarContract, mobileIndexBarPanelContract } from './index-bar';
import { mobileJumboTabsContract, mobileJumboTabsTabContract } from './jumbo-tabs';
import { mobileNavBarContract } from './nav-bar';
import { mobileSideBarContract, mobileSideBarItemContract } from './side-bar';
import { mobileTabBarContract, mobileTabBarItemContract } from './tab-bar';
import { mobileTabsContract, mobileTabsTabContract } from './tabs';

export * from './capsule-tabs';
export * from './index-bar';
export * from './jumbo-tabs';
export * from './nav-bar';
export * from './side-bar';
export * from './tab-bar';
export * from './tabs';

export const mobileNavigationContracts: ComponentContract[] = [
  mobileCapsuleTabsContract,
  mobileCapsuleTabsTabContract,
  mobileIndexBarContract,
  mobileIndexBarPanelContract,
  mobileJumboTabsContract,
  mobileJumboTabsTabContract,
  mobileNavBarContract,
  mobileSideBarContract,
  mobileSideBarItemContract,
  mobileTabBarContract,
  mobileTabBarItemContract,
  mobileTabsContract,
  mobileTabsTabContract,
];
