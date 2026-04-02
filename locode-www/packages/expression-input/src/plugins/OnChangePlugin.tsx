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
  singleLine = false,
}: {
  onChange: (text: string) => void;
  debounceMs?: number;
  singleLine?: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastTextRef = useRef<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const unregister = editor.registerUpdateListener(({ editorState }) => {
      const serialize = () => {
        // Don't fire during IME composition — wait for the final committed text.
        if (editor.isComposing()) {
          return;
        }

        let text = editorStateToText(editorState);

        // In single-line mode, the SingleLinePlugin asynchronously merges
        // paragraphs, causing text to oscillate between "A\nB" and "AB".
        // Normalise here so we only ever emit the single-line form.
        if (singleLine) {
          text = text.replace(/\n/g, '');
        }

        if (text === lastTextRef.current) {
          return;
        }
        lastTextRef.current = text;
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
  }, [editor, debounceMs, singleLine]);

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
