import { describe, expect, it } from 'vitest'
import { filesFromClipboard } from '../packages/web-ui/src/chat/clipboardAttachments.js'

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

  it('extracts one image when clipboard views wrap it with different timestamps', async () => {
    const imageFromFiles = new File(['png'], 'image.png', { type: 'image/png', lastModified: 1 })
    const imageFromItems = new File(['png'], 'image.png', { type: 'image/png', lastModified: 2 })
    const files = filesFromClipboard(clipboardData({
      files: [imageFromFiles],
      items: [clipboardFileItem(imageFromItems)],
    }), timestamp())
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('pasted-image-20260513-153012.png')
    expect(await files[0].text()).toBe('png')
  })

  it('keeps separate images with identical metadata within one paste', async () => {
    const first = new File(['first'], 'image.png', { type: 'image/png', lastModified: 2 })
    const second = new File(['other'], 'image.png', { type: 'image/png', lastModified: 2 })
    const files = filesFromClipboard(clipboardData({
      files: [first, second],
      items: [clipboardFileItem(first), clipboardFileItem(second)],
    }), timestamp())
    expect(files).toHaveLength(2)
    expect(await Promise.all(files.map(file => file.text()))).toEqual(['first', 'other'])
  })

  it('extracts files when clipboard items contain no readable file', () => {
    const image = new File(['png'], 'image.png', { type: 'image/png', lastModified: 2 })
    const unreadableItem = { ...clipboardFileItem(image), getAsFile: () => null }
    const files = filesFromClipboard(clipboardData({
      files: [image],
      items: [clipboardTextItem(), unreadableItem],
    }), timestamp())
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('pasted-image-20260513-153012.png')
  })

  it('keeps an intentional second paste of the same image', () => {
    const image = new File(['png'], 'image.png', { type: 'image/png', lastModified: 2 })
    const data = clipboardData({ files: [image], items: [clipboardFileItem(image)] })
    const firstPaste = filesFromClipboard(data, timestamp())
    const secondPaste = filesFromClipboard(data, timestamp())
    expect(firstPaste).toHaveLength(1)
    expect(secondPaste).toHaveLength(1)
  })

  it('reads the file list once without materializing a second clipboard view', () => {
    const image = new File(['png'], 'image.png', { type: 'image/png', lastModified: 2 })
    const unreadItem = {
      ...clipboardFileItem(image),
      getAsFile: () => { throw new Error('second view read') },
    }
    expect(filesFromClipboard(clipboardData({
      files: [image],
      items: [unreadItem],
    }), timestamp())).toHaveLength(1)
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
