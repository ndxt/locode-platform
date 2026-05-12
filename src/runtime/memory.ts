export interface RuntimeMemoryLoader {
  load(context: { cwd: string; sessionId: string }): Promise<string>
}
