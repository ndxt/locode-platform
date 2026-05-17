import type { WorkspaceAdapter } from '@local/claude-code-agent-runtime/browser'
import {
  importBrowserSkillZip,
  type BrowserSkillZipImportResult,
} from '@local/claude-code-agent-web'

export type SkillZipFile = Blob & { name?: string }

export interface SkillZipImportSuccess {
  fileName: string
  result: BrowserSkillZipImportResult
}

export interface SkillZipImportSkipped {
  fileName: string
  reason: string
}

export interface SkillZipImportFailure {
  fileName: string
  message: string
}

export interface SkillZipBatchImportResult {
  imported: SkillZipImportSuccess[]
  skipped: SkillZipImportSkipped[]
  failed: SkillZipImportFailure[]
}

export async function importSkillZipFiles(input: {
  workspace: WorkspaceAdapter
  cwd: string
  files: SkillZipFile[]
  confirmOverwrite?: (input: { fileName: string; message: string }) => boolean | Promise<boolean>
}): Promise<SkillZipBatchImportResult> {
  const imported: SkillZipImportSuccess[] = []
  const skipped: SkillZipImportSkipped[] = []
  const failed: SkillZipImportFailure[] = []

  for (const file of input.files) {
    const fileName = file.name ?? 'skill.zip'
    try {
      const result = await importBrowserSkillZip({
        workspace: input.workspace,
        cwd: input.cwd,
        file,
      })
      imported.push({ fileName, result })
    } catch (error) {
      const message = errorToMessage(error)
      if (!message.startsWith('Skill already exists:')) {
        failed.push({ fileName, message })
        continue
      }

      const shouldOverwrite = await input.confirmOverwrite?.({ fileName, message })
      if (!shouldOverwrite) {
        skipped.push({ fileName, reason: message })
        continue
      }

      try {
        const result = await importBrowserSkillZip({
          workspace: input.workspace,
          cwd: input.cwd,
          file,
          overwrite: true,
        })
        imported.push({ fileName, result })
      } catch (overwriteError) {
        failed.push({ fileName, message: errorToMessage(overwriteError) })
      }
    }
  }

  return { imported, skipped, failed }
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
