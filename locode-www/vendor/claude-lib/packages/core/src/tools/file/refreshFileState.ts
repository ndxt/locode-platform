import type { ToolServices } from '../types.js'

type WrittenFileFallback = {
  content: string
  timestamp?: number
  contentHash?: string
  version?: string
}

export async function refreshFileStateAfterWrite(
  services: Pick<ToolServices, 'workspace' | 'fileState'>,
  filePath: string,
  fallback: WrittenFileFallback,
): Promise<void> {
  const current = await services.workspace.readTextWithMetadata(filePath)
  if (current.exists) {
    services.fileState.set(filePath, {
      content: current.content,
      timestamp: current.mtimeMs,
      contentHash: current.contentHash,
      version: current.version,
      isPartialView: false,
    })
    return
  }

  services.fileState.set(filePath, {
    content: fallback.content,
    timestamp: fallback.timestamp,
    contentHash: fallback.contentHash,
    version: fallback.version,
    isPartialView: false,
  })
}
