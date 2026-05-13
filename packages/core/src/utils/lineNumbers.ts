export function addLineNumbers(content: string, startLine = 1): string {
  if (content.length === 0) return ''
  return content
    .split('\n')
    .map((line, index) => `${String(startLine + index).padStart(6, ' ')}\t${line}`)
    .join('\n')
}
