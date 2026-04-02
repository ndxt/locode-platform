import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getRoot, KEY_ENTER_COMMAND, COMMAND_PRIORITY_HIGH, ElementNode } from 'lexical';

/**
 * Plugin that constrains the editor to a single line.
 * - Blocks Enter key from creating new paragraphs
 * - Merges paragraphs when multiple appear (e.g. from pasting)
 */
export function SingleLinePlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event) => {
        if (event) {
          event.preventDefault();
        }
        return true; // Handled – prevent default newline
      },
      COMMAND_PRIORITY_HIGH,
    );
  }, [editor]);

  // Merge multiple paragraphs into one on any update
  useEffect(() => {
    return editor.registerUpdateListener(() => {
      editor.update(() => {
        const root = $getRoot();
        const children = root.getChildren();
        if (children.length <= 1) return;

        const first = children[0];
        if (!first || !(first instanceof ElementNode)) return;

        for (let i = 1; i < children.length; i++) {
          const child = children[i];
          if (!child) continue;
          if (child instanceof ElementNode) {
            const grandChildren = child.getChildren();
            for (const gc of grandChildren) {
              first.append(gc);
            }
          }
          child.remove();
        }
      });
    });
  }, [editor]);

  return null;
}
