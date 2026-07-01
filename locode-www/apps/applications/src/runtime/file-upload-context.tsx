import { createContext } from 'react';
import { resolveLocodeApiPrefix } from '../../../locode-shell/src/locode/client';

export interface FileUploadRuntimeContextValue {
  apiPrefix?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
}

export const FileUploadRuntimeContext = createContext<FileUploadRuntimeContextValue>({
  apiPrefix: resolveLocodeApiPrefix(),
});
