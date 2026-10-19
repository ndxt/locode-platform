export function filesFromClipboard(data: DataTransfer, now = new Date()): File[] {
  const clipboardFiles = Array.from(data.files ?? [])
  // Both clipboard views describe the same files but may create different File wrappers.
  const files = clipboardFiles.length > 0
    ? clipboardFiles
    : Array.from(data.items ?? [])
      .filter(item => item.kind === 'file')
      .map(item => item.getAsFile())
      .filter((file): file is File => Boolean(file))
  return files.map(file => normalizePastedImageName(file, now))
}

function normalizePastedImageName(file: File, now: Date): File {
  if (!file.type.startsWith('image/') || !isGenericImageName(file.name)) return file
  return new File([file], `pasted-image-${formatTimestamp(now)}.${extensionFromMime(file.type)}`, {
    type: file.type,
    lastModified: file.lastModified || now.getTime(),
  })
}

function isGenericImageName(name: string): boolean {
  const normalized = name.trim().toLowerCase()
  return normalized === '' ||
    normalized === 'image.png' ||
    normalized === 'image.jpg' ||
    normalized === 'image.jpeg' ||
    normalized === 'image.webp' ||
    normalized === 'clipboard.png' ||
    normalized === 'screenshot.png'
}

function extensionFromMime(mimeType: string): string {
  const normalized = mimeType.toLowerCase()
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpeg'
  if (normalized === 'image/webp') return 'webp'
  if (normalized === 'image/gif') return 'gif'
  if (normalized === 'image/svg+xml') return 'svg'
  if (normalized === 'image/bmp') return 'bmp'
  return 'png'
}

function formatTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('')
}
