import type Vditor from 'vditor';
import type { SupportedLocale } from '@shenbi/i18n';
import { vditorLocaleResources, vditorMessages } from './i18n';

/** Update Vditor's chrome in place; never touch editable text, selection or undo stacks. */
export function updateVditorLocale(
  editor: Vditor,
  locale: SupportedLocale,
  placeholder: string,
): void {
  const runtime = editor.vditor;
  const messages = vditorMessages(locale);
  window.VditorI18n = messages;
  runtime.options.lang = locale === 'zh-CN' ? 'zh_CN' : 'en_US';
  runtime.options.i18n = messages;
  runtime.options.placeholder = placeholder;

  // The installed Vditor reads this global for newly created popovers. Its already mounted
  // toolbar/popovers have cached text, so update those nodes without rebuilding the editor.
  const substitutions = Object.keys(messages)
    .flatMap((key) => {
      const target = messages[key as keyof typeof messages];
      return Object.values(vditorLocaleResources).map((resources) => ({
        key,
        source: resources.library[key as keyof typeof resources.library],
        target,
      }));
    })
    .sort((left, right) => right.source.length - left.source.length);
  const translate = (text: string, toolbar: boolean): string => {
    for (const { key, source, target } of substitutions) {
      // zh_CN uses the same word for the headings tool and an image/link title field.
      // The toolbar owns headings; popovers own title fields. Keep their English distinct.
      if ((key === 'title' && toolbar) || (key === 'headings' && !toolbar)) continue;
      const index = text.indexOf(source);
      if (index < 0 || text.slice(0, index).trim()) continue;
      const suffix = text.slice(index + source.length);
      if (!suffix.trim() || /^\s*(?:<|&lt;)/.test(suffix)) {
        return text.slice(0, index) + target + suffix;
      }
    }
    return text;
  };

  // Deliberately exclude the hint list (user resource names), outline body (user headings),
  // preview and editable DOM. Only library-owned controls are eligible for relabeling.
  const chrome = [
    runtime.toolbar?.element,
    runtime.wysiwyg?.popover,
    runtime.wysiwyg?.selectPopover,
    runtime.element.querySelector<HTMLElement>('.vditor-outline__title'),
  ];
  for (const root of chrome) {
    if (!root) continue;
    for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
      for (const attribute of ['aria-label', 'title', 'placeholder']) {
        const before = element.getAttribute(attribute);
        if (before !== null) {
          const after = translate(before, root === runtime.toolbar?.element);
          if (after !== before) element.setAttribute(attribute, after);
        }
      }
    }
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const before = node.textContent ?? '';
      const after = translate(before, root === runtime.toolbar?.element);
      if (after !== before) node.textContent = after;
    }
  }
  for (const editable of [runtime.wysiwyg?.element, runtime.ir?.element, runtime.sv?.element]) {
    if (!editable) continue;
    editable.setAttribute('placeholder', placeholder);
    editable.setAttribute('aria-label', placeholder);
  }
}
