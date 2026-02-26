import * as vscode from 'vscode';
import * as path from 'path';

export class JsonlEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'jsonlPrettyEditor.editor';

  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    return vscode.window.registerCustomEditorProvider(
      JsonlEditorProvider.viewType,
      new JsonlEditorProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      }
    );
  }

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Convert compact JSONL → pretty-printed text (one blank line between objects) */
  static jsonlToPretty(text: string): string {
    const lines = text.split('\n');
    const parts: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === '') continue;
      try {
        parts.push(JSON.stringify(JSON.parse(trimmed), null, 2));
      } catch {
        parts.push(trimmed);
      }
    }

    return parts.join('\n\n') + (parts.length ? '\n' : '');
  }

  /** Convert pretty-printed text → compact JSONL (one object per line) */
  static prettyToJsonl(text: string): string {
    const objects = JsonlEditorProvider.extractJsonObjects(text);
    if (objects.length === 0) return '';
    return objects.map(o => {
      try {
        return JSON.stringify(JSON.parse(o));
      } catch {
        return o.replace(/\n/g, ' ').trim();
      }
    }).join('\n') + '\n';
  }

  /**
   * Extract top-level JSON values from pretty-printed text by tracking
   * brace/bracket depth and string boundaries.
   */
  static extractJsonObjects(text: string): string[] {
    const results: string[] = [];
    let i = 0;
    const len = text.length;

    while (i < len) {
      // Skip whitespace between objects
      while (i < len && /\s/.test(text[i])) i++;
      if (i >= len) break;

      const ch = text[i];

      if (ch === '{' || ch === '[') {
        // Track depth to find the matching close
        const open = ch;
        const close = ch === '{' ? '}' : ']';
        let depth = 1;
        let j = i + 1;
        let inString = false;
        let escape = false;

        while (j < len && depth > 0) {
          const c = text[j];
          if (escape) {
            escape = false;
          } else if (c === '\\' && inString) {
            escape = true;
          } else if (c === '"') {
            inString = !inString;
          } else if (!inString) {
            if (c === open) depth++;
            else if (c === close) depth--;
          }
          j++;
        }

        results.push(text.slice(i, j));
        i = j;
      } else if (ch === '"') {
        // Bare string value
        let j = i + 1;
        let escape = false;
        while (j < len) {
          const c = text[j];
          if (escape) { escape = false; }
          else if (c === '\\') { escape = true; }
          else if (c === '"') { j++; break; }
          j++;
        }
        results.push(text.slice(i, j));
        i = j;
      } else {
        // Bare primitive (number, true, false, null)
        let j = i;
        while (j < len && !/[\s,\}\]]/.test(text[j])) j++;
        const token = text.slice(i, j);
        if (token.length > 0) results.push(token);
        i = j;
      }
    }

    return results;
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.file(path.join(this.context.extensionPath, 'dist')),
      ],
    };

    const webviewJsUri = webviewPanel.webview.asWebviewUri(
      vscode.Uri.file(path.join(this.context.extensionPath, 'dist', 'webview.js'))
    );

    webviewPanel.webview.html = this.getHtml(webviewPanel.webview, webviewJsUri);

    let isApplyingEdit = false;

    const updateWebview = () => {
      const pretty = JsonlEditorProvider.jsonlToPretty(document.getText());
      webviewPanel.webview.postMessage({ type: 'update', text: pretty });
    };

    webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      switch (msg.type) {
        case 'edit': {
          const newJsonl = JsonlEditorProvider.prettyToJsonl(msg.text as string);
          if (newJsonl === document.getText()) return;

          isApplyingEdit = true;
          const edit = new vscode.WorkspaceEdit();
          edit.replace(
            document.uri,
            new vscode.Range(0, 0, document.lineCount, 0),
            newJsonl
          );
          await vscode.workspace.applyEdit(edit);
          isApplyingEdit = false;
          break;
        }
        case 'ready':
          updateWebview();
          break;
      }
    });

    const changeSubscription = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString() && !isApplyingEdit) {
        updateWebview();
      }
    });

    webviewPanel.onDidDispose(() => {
      changeSubscription.dispose();
    });

    updateWebview();
  }

  private getHtml(webview: vscode.Webview, webviewJsUri: vscode.Uri): string {
    const nonce = getNonce();
    return /*html*/ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; font-src ${webview.cspSource};">
  <title>JSONL Pretty Editor</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; width: 100%; overflow: hidden; }
    body {
      background: var(--vscode-editor-background);
      color: var(--vscode-editor-foreground);
    }
    #editor { height: 100%; width: 100%; }
    .cm-editor { height: 100%; }
    .cm-editor.cm-focused { outline: none !important; }
  </style>
</head>
<body>
  <div id="editor"></div>
  <script nonce="${nonce}" src="${webviewJsUri}"></script>
</body>
</html>`;
  }
}

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
