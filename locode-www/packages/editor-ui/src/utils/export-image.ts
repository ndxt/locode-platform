import type { Options } from 'html-to-image/lib/types';

type ToPng = (node: HTMLElement, options?: Options) => Promise<string>;

const DEFAULT_IMAGE_BACKGROUND = '#ffffff';

export function sanitizeExportFileName(value: string | undefined, fallback = 'canvas'): string {
  return (
    (value ?? fallback)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120) || fallback
  );
}

function downloadUrl(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function exportElementAsPng(
  element: HTMLElement | null | undefined,
  fileName: string | undefined,
): Promise<void> {
  if (!element) {
    throw new Error('导出画布尚未准备好');
  }

  const { toPng } = await import('html-to-image') as { toPng: ToPng };
  const dataUrl = await toPng(element, {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor: DEFAULT_IMAGE_BACKGROUND,
    filter: (node: HTMLElement) => {
      if (!(node instanceof HTMLElement)) {
        return true;
      }
      return !node.closest('.canvas-toolbar-layer, [data-export-exclude="true"]');
    },
  });
  downloadUrl(dataUrl, `${sanitizeExportFileName(fileName)}.png`);
}
