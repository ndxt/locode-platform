import type { ComponentContract } from '../../../types/contract';
import {
  mobileCalendarContract,
  mobileCalendarPickerContract,
  mobileCalendarPickerViewContract,
  mobileDropdownContract,
  mobileDropdownItemContract,
  mobileFloatingBubbleContract,
  mobileImageUploaderContract,
  mobileNumberKeyboardContract,
  mobilePasscodeInputContract,
  mobileResultPageCardContract,
  mobileResultPageContract,
  mobileTreeSelectContract,
  mobileVirtualInputContract,
} from './basic';

export * from './basic';

export const mobileExperimentalContracts: ComponentContract[] = [
  mobileCalendarContract,
  mobileCalendarPickerContract,
  mobileCalendarPickerViewContract,
  mobileDropdownContract,
  mobileDropdownItemContract,
  mobileFloatingBubbleContract,
  mobileImageUploaderContract,
  mobileNumberKeyboardContract,
  mobilePasscodeInputContract,
  mobileResultPageContract,
  mobileResultPageCardContract,
  mobileTreeSelectContract,
  mobileVirtualInputContract,
];
