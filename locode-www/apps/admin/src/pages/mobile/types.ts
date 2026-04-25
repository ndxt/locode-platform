export type MobileRow = Record<string, unknown> & {
  apkId?: string;
  apkVersion?: string;
  apkType?: string;
  apkFileId?: string;
};

export type MobileData = {
  applicationId?: string;
  apkVersion?: string;
  apkType?: string;
  apkFileId?: string;
  publishDesc?: string;
};

export type SetMobileProps = {
  applicationId: string;
  onOk: () => void;
};

export type MobileOperationProps = {
  row?: MobileRow;
  onRemove: (row: MobileRow) => Promise<void>;
};
