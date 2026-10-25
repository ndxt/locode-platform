import { toolError } from '../types.js';

export function incompleteReadError(filePath: string) {
  const nextRead = { toolName: 'Read', input: { file_path: filePath } };
  return toolError(
    `File has only been partially read, and this operation requires a complete file snapshot. Call Read once with ${JSON.stringify(nextRead.input)}, omitting offset and limit. Separate partial reads are not combined; do not retry until the full untruncated read succeeds.`,
    { filePath, nextRead, writeAttempted: false },
    'AGENT_FILE_READ_INCOMPLETE',
  );
}
