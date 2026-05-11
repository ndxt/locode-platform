import type dayjs from 'dayjs';

type CalendarDayjs = ReturnType<typeof dayjs>;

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
  current: CalendarDayjs;
  options: CalendarOption[];
  onOk: () => void;
};
