import type { RuntimeMessage } from '@local/claude-code-agent-runtime/node'

const MAX_TITLE_CHARS = 42

export function buildSessionTitleMessages(prompt: string): RuntimeMessage[] {
  return [
    {
      id: 'session_title_user',
      role: 'user',
      content: [
        '请为下面这轮用户需求生成一个聊天标题。',
        '',
        '要求：',
        '- 中文优先。',
        '- 8 到 18 个汉字或等价短语。',
        '- 只返回标题文本，不要解释，不要 Markdown，不要引号。',
        '- 不要包含 <locode-context>、applicationId、文件路径或模型名称。',
        '',
        '用户需求：',
        prompt,
      ].join('\n'),
    },
  ]
}

export function sanitizeGeneratedSessionTitle(value: unknown): string {
  if (typeof value !== 'string') return ''
  let title = value
    .replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!title) return ''

  const jsonTitle = title.match(/"title"\s*:\s*"([^"]+)"/i)?.[1]
  if (jsonTitle) title = jsonTitle

  title = title
    .split(/\r?\n/)[0]
    .replace(/^(标题|title)\s*[:：]\s*/i, '')
    .replace(/^[`"'“”‘’「」『』【】\s]+|[`"'“”‘’「」『』【】\s]+$/g, '')
    .replace(/[。.!！?？；;，,、]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!title || /^session[_-]/i.test(title) || title.startsWith('<locode-context>')) return ''
  return title.length > MAX_TITLE_CHARS ? `${title.slice(0, MAX_TITLE_CHARS - 3)}...` : title
}
