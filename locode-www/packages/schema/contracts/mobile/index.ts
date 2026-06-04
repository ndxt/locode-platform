import type { ComponentContract } from '../../types/contract';
import { mobileChartContracts } from './charts';
import { mobileDataDisplayContracts } from './data-display';
import { mobileDataEntryContracts } from './data-entry';
import { mobileFeedbackContracts } from './feedback';
import { mobileGeneralContracts } from './general';
import { mobileLayoutContracts } from './layout';
import { mobileNavigationContracts } from './navigation';
import { mobileOtherContracts } from './other';

export * from './layout';
export * from './general';
export * from './navigation';
export * from './data-entry';
export * from './data-display';
export * from './feedback';
export * from './other';
export * from './charts';
export * from './state-presets';

export const mobileContracts: ComponentContract[] = [
  ...mobileLayoutContracts,
  ...mobileGeneralContracts,
  ...mobileNavigationContracts,
  ...mobileDataEntryContracts,
  ...mobileDataDisplayContracts,
  ...mobileFeedbackContracts,
  ...mobileOtherContracts,
  ...mobileChartContracts,
];
