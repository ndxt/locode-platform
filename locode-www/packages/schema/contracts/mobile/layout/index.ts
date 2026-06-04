import type { ComponentContract } from '../../../types/contract';
import { mobileAutoCenterContract } from './auto-center';
import { mobileDividerContract } from './divider';
import { mobileGridContract, mobileGridItemContract } from './grid';
import { mobileSafeAreaContract } from './safe-area';
import { mobileSpaceContract } from './space';

export * from './auto-center';
export * from './divider';
export * from './grid';
export * from './safe-area';
export * from './space';

export const mobileLayoutContracts: ComponentContract[] = [
  mobileAutoCenterContract,
  mobileDividerContract,
  mobileGridContract,
  mobileGridItemContract,
  mobileSafeAreaContract,
  mobileSpaceContract,
];
