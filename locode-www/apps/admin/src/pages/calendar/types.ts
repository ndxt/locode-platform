import type { Dayjs } from 'dayjs';

export type CalendarFlag = {
  key?: string | number;
  topUnit?: string;
  workDay?: string;
  workDate?: string;
  dayType?: string;
  workDayDesc?: string;
};

export type CalendarOption = {
  value: string;
  label: string;
};

export type SetFlagProps = {
  current: Dayjs;
  options: CalendarOption[];
  onOk: () => void;
};
