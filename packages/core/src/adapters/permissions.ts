import type { PermissionAdapter } from './types.js'
import type { PermissionDecision, ToolPermissionRequest } from '../protocol/permissions.js'

export function createManualPermissionAdapter(): PermissionAdapter {
  return {
    async decide(request: ToolPermissionRequest): Promise<PermissionDecision> {
      return {
        behavior: 'ask',
        message: request.message,
      }
    },
  }
}
