export function fileNameFromPath(path: string): string {
  return path.split('/').filter(Boolean).at(-1) ?? path
}

export function fileLanguage(path: string | undefined): string {
  const ext = fileExtension(path)
  const languages: Record<string, string> = {
    css: 'CSS',
    html: 'HTML',
    js: 'JavaScript',
    json: 'JSON',
    jsx: 'JavaScript JSX',
    md: 'Markdown',
    mjs: 'JavaScript',
    ts: 'TypeScript',
    tsx: 'TypeScript JSX',
    txt: 'Plain Text',
    xml: 'XML',
    yaml: 'YAML',
    yml: 'YAML',
  }
  return languages[ext] ?? 'Plain Text'
}

export function fileBadge(path: string | undefined): string {
  const ext = fileExtension(path)
  const badges: Record<string, string> = {
    css: 'CSS',
    html: 'HT',
    js: 'JS',
    json: 'JS',
    jsx: 'JS',
    md: 'MD',
    mjs: 'JS',
    ts: 'TS',
    tsx: 'TS',
    txt: 'TXT',
    xml: 'XML',
    yaml: 'YA',
    yml: 'YA',
  }
  return badges[ext] ?? 'TXT'
}

export function fileExtension(path: string | undefined): string {
  const name = fileNameFromPath(path ?? '').toLowerCase()
  const index = name.lastIndexOf('.')
  return index === -1 ? '' : name.slice(index + 1)
}
