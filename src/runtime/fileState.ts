export interface ReadFileStateEntry {
  content: string
  timestamp?: number
  offset?: number
  limit?: number
  isPartialView?: boolean
  contentHash?: string
  version?: string
  etag?: string
}

export class FileStateCache {
  private readonly entries = new Map<string, ReadFileStateEntry>()

  get(path: string): ReadFileStateEntry | undefined {
    return this.entries.get(path)
  }

  set(path: string, state: ReadFileStateEntry): void {
    this.entries.set(path, state)
  }

  delete(path: string): void {
    this.entries.delete(path)
  }

  clear(): void {
    this.entries.clear()
  }

  clone(): FileStateCache {
    const cache = new FileStateCache()
    for (const [key, value] of this.entries) {
      cache.set(key, { ...value })
    }
    return cache
  }
}
