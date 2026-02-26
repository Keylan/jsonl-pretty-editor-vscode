import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { json } from '@codemirror/lang-json';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, HighlightStyle, bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { history, historyKeymap } from '@codemirror/commands';

const vscode = (window as any).acquireVsCodeApi();

// CodeMirror theme that inherits from VS Code's CSS variables
const vscodeTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--vscode-editor-background)',
    color: 'var(--vscode-editor-foreground)',
    fontFamily: 'var(--vscode-editor-font-family)',
    fontSize: 'var(--vscode-editor-font-size)',
  },
  '.cm-content': {
    caretColor: 'var(--vscode-editorCursor-foreground)',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--vscode-editorCursor-foreground)',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--vscode-editor-selectionBackground)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--vscode-editorGutter-background, var(--vscode-editor-background))',
    color: 'var(--vscode-editorLineNumber-foreground)',
    borderRight: '1px solid var(--vscode-editorGroup-border, transparent)',
  },
  '.cm-activeLineGutter': {
    color: 'var(--vscode-editorLineNumber-activeForeground)',
    backgroundColor: 'transparent',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--vscode-editor-lineHighlightBackground, transparent)',
  },
  '.cm-matchingBracket': {
    backgroundColor: 'var(--vscode-editorBracketMatch-background, #0064001a)',
    outline: '1px solid var(--vscode-editorBracketMatch-border, #888)',
  },
});

const vscodeHighlightStyle = HighlightStyle.define([
  { tag: tags.string, color: 'var(--vscode-debugTokenExpression-string, #ce9178)' },
  { tag: tags.number, color: 'var(--vscode-debugTokenExpression-number, #b5cea8)' },
  { tag: tags.bool, color: 'var(--vscode-debugTokenExpression-boolean, #569cd6)' },
  { tag: tags.null, color: 'var(--vscode-debugTokenExpression-value, #569cd6)' },
  { tag: tags.propertyName, color: 'var(--vscode-symbolIcon-propertyForeground, #9cdcfe)' },
  { tag: tags.punctuation, color: 'var(--vscode-editor-foreground)' },
]);

let editor: EditorView | null = null;
let ignoreNextUpdate = false;
let editTimeout: ReturnType<typeof setTimeout> | null = null;

function createEditor(text: string) {
  const parent = document.getElementById('editor')!;

  if (editor) {
    editor.destroy();
  }

  editor = new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [
        json(),
        lineNumbers(),
        bracketMatching(),
        closeBrackets(),
        foldGutter(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        history(),
        vscodeTheme,
        syntaxHighlighting(vscodeHighlightStyle),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...closeBracketsKeymap,
          ...foldKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            scheduleEdit();
          }
        }),
        EditorView.lineWrapping,
      ],
    }),
    parent,
  });
}

function scheduleEdit() {
  if (editTimeout) clearTimeout(editTimeout);
  editTimeout = setTimeout(() => {
    if (!editor) return;
    const text = editor.state.doc.toString();
    ignoreNextUpdate = true;
    vscode.postMessage({ type: 'edit', text });
  }, 400);
}

// Listen for messages from the extension
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg.type === 'update') {
    if (ignoreNextUpdate) {
      ignoreNextUpdate = false;
      return;
    }
    if (!editor) {
      createEditor(msg.text);
    } else {
      // Replace content preserving undo history
      const currentText = editor.state.doc.toString();
      if (msg.text !== currentText) {
        editor.dispatch({
          changes: { from: 0, to: currentText.length, insert: msg.text },
        });
      }
    }
  }
});

vscode.postMessage({ type: 'ready' });
