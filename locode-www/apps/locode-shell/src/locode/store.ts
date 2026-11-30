export interface LocodeApplicationDetail {
  applicationId?: string | undefined;
  appName?: string | undefined;
  logoFileId?: string | undefined;
  topUnit?: string | undefined;
  tenantName?: string | undefined;
  appType?: string | undefined;
  appStatus?: string | undefined;
  appSetUp?: Record<string, unknown> | undefined;
  raw: Record<string, unknown>;
}
