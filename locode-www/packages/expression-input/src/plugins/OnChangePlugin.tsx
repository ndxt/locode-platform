import { useEffect, useRef } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getRoot, ElementNode, type EditorState } from 'lexical';

/**
 * Plugin that serializes the editor content to a plain text string
 * on every change and invokes `onChange`.
 *
 * ExpressionNode → `{{ path }}`
 * TextNode → literal text
 */
export function OnChangePlugin({
  onChange,
  debounceMs = 0,
}: {
  onChange: (text: string) => void;
  debounceMs?: number;
}) {
  const [editor] = useLexicalComposerContext();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const unregister = editor.registerUpdateListener(({ editorState }) => {
      const serialize = () => {
        const text = editorStateToText(editorState);
        onChangeRef.current(text);
      };

      if (debounceMs > 0) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(serialize, debounceMs);
      } else {
        serialize();
      }
    });

    return () => {
      unregister();
      if (timer) clearTimeout(timer);
    };
  }, [editor, debounceMs]);

  return null;
}

/**
 * Convert a Lexical EditorState to a plain text string.
 * ExpressionNodes are serialized as `{{ path }}` (via getTextContent).
 */
export function editorStateToText(editorState: EditorState): string {
  let text = '';
  editorState.read(() => {
    const root = $getRoot();
    const children = root.getChildren();
    for (let pIdx = 0; pIdx < children.length; pIdx++) {
      if (pIdx > 0) text += '\n';
      const paragraph = children[pIdx];
      if (!paragraph) continue;
      if (paragraph instanceof ElementNode) {
        const inlineChildren = paragraph.getChildren();
        for (const child of inlineChildren) {
          text += child.getTextContent();
        }
      } else {
        text += paragraph.getTextContent();
      }
    }
  });
  return text;
}
