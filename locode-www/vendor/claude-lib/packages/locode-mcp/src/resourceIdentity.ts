/** Resolve workspace aliases using metadata only. Names and paths are not identities. */
export function resolveWorkspaceArtifactId(
  nodes: readonly { id: string; type: string; remoteId?: string; docType?: string }[],
  reference: string,
  docType?: string,
): string {
  const matches = nodes.filter((node) => node.id === reference || node.remoteId === reference);
  if (
    matches.some(
      (node) =>
        node.type !== 'file' ||
        !node.remoteId ||
        (docType &&
          node.docType !== docType &&
          !(
            ['page', 'mobile', 'react-page'].includes(docType) &&
            ['page', 'mobile', 'react-page'].includes(node.docType ?? '')
          )),
    )
  ) {
    throw new Error('Resource reference type does not match the workspace artifact.');
  }
  const identities = new Set(matches.map((node) => node.remoteId!));
  if (identities.size > 1)
    throw new Error('Resource reference is ambiguous; select the artifact again.');
  return identities.size ? [...identities][0]! : reference;
}
