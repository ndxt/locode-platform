export interface LocodeExternalWorkspaceChange {
  applicationId: string;
  source: 'locode-shell-poll';
  fileTreeUpdatedAt: string;
  reason: 'file-tree-manifest-updated';
  detectedAt: number;
}
