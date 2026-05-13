import type { createInterface } from 'node:readline/promises'
import type { PermissionDecision } from '@local/claude-code-agent-runtime'

export type PermissionPromptState = {
  allowAll: boolean
}

export async function askPermissionDecision(
  rl: ReturnType<typeof createInterface>,
  state: PermissionPromptState,
): Promise<PermissionDecision> {
  while (true) {
    const answer = (await rl.question('Allow this change? [y/N/a] ')).trim().toLowerCase()
    if (answer === 'y' || answer === 'yes' || answer === 'allow') return { behavior: 'allow' }
    if (answer === 'a' || answer === 'all' || answer === 'always') {
      state.allowAll = true
      console.log('Future permission requests will be allowed for this process.')
      return { behavior: 'allow' }
    }
    if (!answer || answer === 'n' || answer === 'no' || answer === 'deny') {
      return { behavior: 'deny', message: 'Denied by CLI user.' }
    }
    console.log('Enter y to allow, n to deny, or a to allow all future requests.')
  }
}
