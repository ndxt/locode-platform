export type LogSearchParams = {
  topUnit?: string;
  userCode?: string;
  optId?: string;
  optMethod?: string;
  logLevel?: string;
  date?: unknown[];
  [key: string]: unknown;
};

export type LogRow = {
  logId?: string;
  optTime?: string;
  logLevel?: string;
  userName?: string;
  optMethod?: string;
  moduleId?: string;
  optContent?: string;
  newValue?: string;
  more?: LogRow;
  loading?: boolean;
  [key: string]: unknown;
};

export type LogTimeProps = {
  value?: unknown;
};

export type LogLevelProps = {
  value?: unknown;
};
