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
  apkFileName?: string;
  apkFileSize?: number;
  publishDate?: string;
  publishDesc?: string;
};

export type SetMobileProps = {
  onOk: () => void;
};

export type MobileOperationProps = {
  row?: MobileRow;
  onRemove: (row: MobileRow) => Promise<void>;
};
