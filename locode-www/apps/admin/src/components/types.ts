import type { FormInstance, ModalProps } from 'antd';
import type { ReactNode } from 'react';

export type FormRef = {
  form: FormInstance;
  validate: () => Promise<Record<string, unknown>>;
  reset: () => void;
};

export type TableRef = {
  reload: (
    params?: Record<string, unknown>,
    page?: { current?: number; pageSize?: number },
    sort?: { sort?: string; order?: string },
  ) => Promise<Record<string, unknown>[]>;
};

export type ModalRef = {
  open: () => Promise<void>;
  ok: (payload?: unknown) => Promise<void>;
  cancel: () => Promise<void>;
};

export type SmartModalProps = {
  before?: () => Promise<boolean> | boolean;
  after?: (read: () => void) => Promise<void> | void;
  submit?: (payload?: unknown) => Promise<boolean | void> | boolean | void;
  close?: () => Promise<void> | void;
  trigger?: ReactNode;
} & ModalProps;

export type CaptchaRef = {
  loadCaptcha: () => Promise<void>;
};

export type SendVerifyProps = {
  verifyType: 'R' | 'F';
  sendValue: string;
  checkValue?: () => Promise<unknown>;
};
