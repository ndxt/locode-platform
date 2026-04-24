import type { FormItemConfig } from '@/components/types';

export type PersonalRow = Record<string, unknown>;

export type TenantRow = PersonalRow & {
  topUnit?: string;
  tenantName?: string;
  applied?: boolean;
};

export type JoinTenantProps = {
  onOk?: () => void;
};

export type AutoLoginProps = {
  value?: unknown;
};

export type LoginOperationProps = {
  row?: PersonalRow;
  onCancelAutoLogin: (row: PersonalRow) => Promise<void>;
  onDelete: (row: PersonalRow) => Promise<void>;
};

export type PersonalModalProps = {
  title: string;
  text?: string;
  width?: number;
  items: FormItemConfig[];
  api: (data: Record<string, unknown>) => Promise<unknown>;
  initialData: () => PersonalRow;
  onOk?: (() => void) | undefined;
};

export type PersonalUserProps = {
  userInfo: Record<string, unknown>;
  onOk?: () => void;
};

export type PersonalPasswordProps = {
  userInfo: Record<string, unknown>;
};
