import type { ComponentContract } from '../../../types/contract';
import { mobileBadgeContract, mobileNoticeBarContract } from './basic';

export * from './basic';

export const mobileGuidanceContracts: ComponentContract[] = [
  mobileBadgeContract,
  mobileNoticeBarContract,
];
