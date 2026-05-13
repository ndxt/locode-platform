import { describe, expect, it } from 'vitest'
import { filesFromClipboard } from '../apps/web/src/chat/clipboardAttachments.js'

describe('web clipboard attachments', () => {
  it('extracts files from clipboard files', () => {
    const file = new File(['hello'], 'note.txt', { type: 'text/plain', lastModified: 1 })
    const files = filesFromClipboard(clipboardData({ files: [file] }))
    expect(files).toHaveLength(1)
    expect(files[0]).toBe(file)
  })

  it('extracts image files from clipboard items', () => {
    const image = new File(['png'], 'screenshot.png', { type: 'image/png', lastModified: 2 })
    const files = filesFromClipboard(clipboardData({ items: [clipboardFileItem(image)] }), timestamp())
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('pasted-image-20260513-153012.png')
    expect(files[0].type).toBe('image/png')
  })

  it('returns no files for text-only clipboard data', () => {
    expect(filesFromClipboard(clipboardData({ items: [clipboardTextItem()] }))).toEqual([])
  })

  it('renames generic pasted image names', () => {
    const image = new File(['jpg'], 'image.jpeg', { type: 'image/jpeg', lastModified: 3 })
    const files = filesFromClipboard(clipboardData({ files: [image] }), timestamp())
    expect(files[0].name).toBe('pasted-image-20260513-153012.jpeg')
  })

  it('deduplicates files that appear in files and items', () => {
    const file = new File(['hello'], 'note.txt', { type: 'text/plain', lastModified: 4 })
    const files = filesFromClipboard(clipboardData({
      files: [file],
      items: [clipboardFileItem(file)],
    }))
    expect(files).toHaveLength(1)
  })
})

function timestamp(): Date {
  return new Date(2026, 4, 13, 15, 30, 12)
}

function clipboardData(input: { files?: File[]; items?: DataTransferItem[] }): DataTransfer {
  return {
    files: fileList(input.files ?? []),
    items: dataTransferItemList(input.items ?? []),
  } as DataTransfer
}

function fileList(files: File[]): FileList {
  return {
    length: files.length,
    item: index => files[index] ?? null,
    ...Object.fromEntries(files.map((file, index) => [index, file])),
  } as unknown as FileList
}

function dataTransferItemList(items: DataTransferItem[]): DataTransferItemList {
  return {
    length: items.length,
    add: () => null,
    clear: () => undefined,
    remove: () => undefined,
    item: index => items[index] ?? null,
    ...Object.fromEntries(items.map((item, index) => [index, item])),
  } as unknown as DataTransferItemList
}

function clipboardFileItem(file: File): DataTransferItem {
  return {
    kind: 'file',
    type: file.type,
    getAsFile: () => file,
    getAsString: () => undefined,
    webkitGetAsEntry: () => null,
  } as DataTransferItem
}

function clipboardTextItem(): DataTransferItem {
  return {
    kind: 'string',
    type: 'text/plain',
    getAsFile: () => null,
    getAsString: callback => callback('hello'),
    webkitGetAsEntry: () => null,
  } as DataTransferItem
}
