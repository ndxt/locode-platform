import type { createInterface } from 'node:readline/promises'
import {
  parseAskUserQuestionInput,
  type AskUserQuestion,
  type AskUserQuestionAnnotation,
  type AskUserQuestionInput,
  type PermissionDecision,
} from '@local/claude-code-agent-runtime'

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

export async function askUserQuestionDecision(
  rl: ReturnType<typeof createInterface>,
  input: unknown,
): Promise<PermissionDecision> {
  const parsed = parseAskUserQuestionInput(input)
  if (!parsed.ok) return { behavior: 'deny', message: parsed.error }

  const answers: Record<string, string> = { ...(parsed.input.answers ?? {}) }
  const annotations: Record<string, AskUserQuestionAnnotation> = {
    ...(parsed.input.annotations ?? {}),
  }

  for (const [index, question] of parsed.input.questions.entries()) {
    const answer = await askQuestion(rl, question, index, parsed.input.questions.length)
    if (answer.cancelled) return { behavior: 'deny', message: 'User declined to answer questions.' }
    answers[question.question] = answer.value
    if (answer.annotation) annotations[question.question] = answer.annotation
    else delete annotations[question.question]
  }

  const updatedInput: AskUserQuestionInput = {
    ...parsed.input,
    answers,
    ...(Object.keys(annotations).length > 0 ? { annotations } : {}),
  }
  return { behavior: 'allow', updatedInput }
}

async function askQuestion(
  rl: ReturnType<typeof createInterface>,
  question: AskUserQuestion,
  index: number,
  total: number,
): Promise<{
  cancelled: boolean
  value: string
  annotation?: AskUserQuestionAnnotation
}> {
  printQuestion(question, index, total)
  return question.multiSelect
    ? askMultiSelectAnswer(rl, question)
    : askSingleSelectAnswer(rl, question)
}

function printQuestion(question: AskUserQuestion, index: number, total: number): void {
  console.log('')
  console.log(`[question ${index + 1}/${total}] ${question.header}: ${question.question}`)
  question.options.forEach((option, optionIndex) => {
    console.log(`  ${optionIndex + 1}. ${option.label}`)
    console.log(`     ${option.description}`)
    if (option.preview) {
      console.log('     Preview:')
      option.preview.split('\n').forEach(line => console.log(`       ${line}`))
    }
  })
  console.log('  0. Other')
}

async function askSingleSelectAnswer(
  rl: ReturnType<typeof createInterface>,
  question: AskUserQuestion,
): Promise<{
  cancelled: boolean
  value: string
  annotation?: AskUserQuestionAnnotation
}> {
  while (true) {
    const raw = (await rl.question(`Choose 1-${question.options.length}, 0 for Other, or c to cancel: `))
      .trim()
      .toLowerCase()
    if (isCancelAnswer(raw)) return { cancelled: true, value: '' }
    const choice = Number.parseInt(raw, 10)
    if (!Number.isInteger(choice) || choice < 0 || choice > question.options.length) {
      console.log(`Enter a number from 0 to ${question.options.length}, or c to cancel.`)
      continue
    }
    if (choice === 0) {
      const custom = await askCustomAnswer(rl)
      if (!custom) continue
      return { cancelled: false, value: custom }
    }
    const option = question.options[choice - 1]
    return {
      cancelled: false,
      value: option.label,
      ...(option.preview ? { annotation: { preview: option.preview } } : {}),
    }
  }
}

async function askMultiSelectAnswer(
  rl: ReturnType<typeof createInterface>,
  question: AskUserQuestion,
): Promise<{
  cancelled: boolean
  value: string
  annotation?: AskUserQuestionAnnotation
}> {
  while (true) {
    const raw = (await rl.question(
      `Choose one or more numbers separated by commas, 0 for Other, or c to cancel: `,
    )).trim().toLowerCase()
    if (isCancelAnswer(raw)) return { cancelled: true, value: '' }
    const choices = raw
      .split(/[,\s]+/)
      .map(part => part.trim())
      .filter(Boolean)
      .map(part => Number.parseInt(part, 10))
    if (
      choices.length === 0 ||
      choices.some(choice => !Number.isInteger(choice) || choice < 0 || choice > question.options.length)
    ) {
      console.log(`Enter numbers from 0 to ${question.options.length}, or c to cancel.`)
      continue
    }

    const labels = Array.from(new Set(choices))
      .filter(choice => choice > 0)
      .map(choice => question.options[choice - 1].label)
    if (choices.includes(0)) {
      const custom = await askCustomAnswer(rl)
      if (custom) labels.push(custom)
    }
    if (labels.length === 0) {
      console.log('Select at least one answer.')
      continue
    }
    return { cancelled: false, value: labels.join(', ') }
  }
}

async function askCustomAnswer(rl: ReturnType<typeof createInterface>): Promise<string> {
  const custom = (await rl.question('Type your answer: ')).trim()
  if (!custom) console.log('Custom answer cannot be empty.')
  return custom
}

function isCancelAnswer(value: string): boolean {
  return value === 'c' || value === 'cancel' || value === 'q' || value === 'quit'
}
