# Copilot Instructions — JSONL Pretty Editor

## Build Commands

```bash
npm run build:all     # Build both extension + webview (required before testing)
npm run build         # Build extension only (src/extension.ts → dist/extension.js)
npm run build:webview # Build webview only (src/webview/webviewMain.ts → dist/webview.js)
npm run watch         # Watch mode for both builds
npm run package       # Package into .vsix
```

Both builds use **esbuild** (not tsc). TypeScript is used for type-checking only.

There are no automated tests. To test manually, press **F5** in VS Code to launch the Extension Development Host, then open a `.jsonl` or `.ndjson` file.

## Architecture

This is a VS Code **Custom Text Editor** extension. It renders JSONL files in a webview with CodeMirror 6 for editing, while persisting changes back as compact JSONL.

**Two separate build targets** with different platforms:

| Build | Entry point | Platform | Output |
|-------|------------|----------|--------|
| Extension | `src/extension.ts` | Node (CJS) | `dist/extension.js` |
| Webview | `src/webview/webviewMain.ts` | Browser (IIFE) | `dist/webview.js` |

**Data flow:**

1. VS Code opens a `.jsonl` file → `JsonlEditorProvider.resolveCustomTextEditor()` creates the webview
2. Extension reads the document and converts compact JSONL → pretty-printed JSON via `jsonlToPretty()`, sends to webview
3. User edits in CodeMirror → webview debounces (400ms) and posts the full text back via `postMessage`
4. Extension converts pretty JSON → compact JSONL via `prettyToJsonl()` and applies a `WorkspaceEdit`
5. An `isApplyingEdit` flag prevents the round-trip from re-triggering the webview update

**Key classes:**

- `JsonlEditorProvider` — implements `CustomTextEditorProvider`; owns the JSONL↔pretty conversion logic and webview lifecycle
- `webviewMain.ts` — standalone browser bundle; creates a CodeMirror editor themed to match VS Code CSS variables

## Conventions

- The webview theme inherits VS Code's CSS variables (`--vscode-editor-*`) so it matches the active color theme automatically.
- `extractJsonObjects()` is a hand-written parser that tracks brace/bracket depth and string escaping — it does **not** use regex splitting. Take care when modifying it.
- The extension uses `retainContextWhenHidden: true` to keep the webview alive when the tab is not focused.
- CSP on the webview uses a nonce for script tags; any new scripts must include the nonce.
