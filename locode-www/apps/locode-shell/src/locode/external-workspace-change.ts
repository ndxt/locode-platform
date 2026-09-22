export type LocodeExternalWorkspaceChange = {
  applicationId: string;
  statusScope: string;
  source: 'locode-mcp-realtime';
  changeId: string;
  detectedAt: number;
  reason: 'file-tree-manifest-updated';
  fileTreeUpdatedAt: string;
  fileTreeRevision: string;
};
