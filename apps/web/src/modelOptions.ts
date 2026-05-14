import { normalizeModelOptions, type ModelOptions } from '@local/claude-code-agent-web-ui'

export async function loadModelOptions(): Promise<ModelOptions> {
  const response = await fetch('/api/model/options')
  if (!response.ok) throw new Error(`Failed to load model options: ${response.status}`)
  return normalizeModelOptions(await response.json())
}
