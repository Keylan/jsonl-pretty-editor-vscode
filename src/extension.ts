import * as vscode from 'vscode';
import { JsonlEditorProvider } from './jsonlEditorProvider';

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    JsonlEditorProvider.register(context)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jsonlPrettyEditor.openWithPrettyEditor', async () => {
      const uri = vscode.window.activeTextEditor?.document.uri;
      if (!uri) return;
      await vscode.commands.executeCommand('vscode.openWith', uri, JsonlEditorProvider.viewType);
    })
  );
}

export function deactivate() {}
