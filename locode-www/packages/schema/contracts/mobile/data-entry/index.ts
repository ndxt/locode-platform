import type { ComponentContract } from '../../../types/contract';
import { fileUploadContract } from '../../page/data-entry/data-entry-4';
import {
  mobileFormContract,
  mobileFormHeaderContract,
  mobileFormItemContract,
  mobileInputContract,
  mobileSearchBarContract,
  mobileSwitchContract,
  mobileTextAreaContract,
} from './form-controls';
import {
  mobileCascadePickerContract,
  mobileCascaderContract,
  mobileCascaderViewContract,
  mobileDatePickerContract,
  mobilePickerContract,
  mobilePickerViewContract,
} from './picker-controls';
import {
  mobileCheckListContract,
  mobileCheckListItemContract,
  mobileCheckboxContract,
  mobileCheckboxGroupContract,
  mobileRadioContract,
  mobileRadioGroupContract,
  mobileRateContract,
  mobileSelectorContract,
  mobileSliderContract,
  mobileStepperContract,
} from './selection-controls';

export * from './form-controls';
export * from './picker-controls';
export * from './selection-controls';

export const mobileDataEntryContracts: ComponentContract[] = [
  mobileCascaderContract,
  mobileCascaderViewContract,
  mobileCheckListContract,
  mobileCheckListItemContract,
  mobileCheckboxContract,
  mobileCheckboxGroupContract,
  fileUploadContract,
  mobileFormContract,
  mobileFormItemContract,
  mobileFormHeaderContract,
  mobileInputContract,
  mobilePickerContract,
  mobileCascadePickerContract,
  mobileDatePickerContract,
  mobilePickerViewContract,
  mobileRadioContract,
  mobileRadioGroupContract,
  mobileRateContract,
  mobileSearchBarContract,
  mobileSelectorContract,
  mobileSliderContract,
  mobileStepperContract,
  mobileSwitchContract,
  mobileTextAreaContract,
];
