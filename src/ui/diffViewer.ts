import * as vscode from 'vscode';

export interface DiffViewerOptions {
    title?: string;
    language?: string;
    showLineNumbers?: boolean;
    readOnly?: boolean;
}

export class DiffViewer {
    private context: vscode.ExtensionContext | undefined;

    constructor(context?: vscode.ExtensionContext) {
        this.context = context;
    }

    /**
     * Show a diff comparison in a webview panel
     */
    async showDiff(
        originalContent: string,
        proposedContent: string,
        title: string = 'Code Diff',
        options: DiffViewerOptions = {}
    ): Promise<vscode.WebviewPanel> {
        const panel = vscode.window.createWebviewPanel(
            'codeDiff',
            title,
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: this.context ? [this.context.extensionUri] : []
            }
        );

        panel.webview.html = this.generateDiffHTML(originalContent, proposedContent, title, options);

        return panel;
    }

    /**
     * Show a side-by-side comparison using VS Code's built-in diff editor
     */
    async showBuiltinDiff(
        originalContent: string,
        proposedContent: string,
        title: string = 'Code Diff'
    ): Promise<void> {
        try {
            // Create temporary files for comparison
            const originalUri = vscode.Uri.parse(`untitled:Original - ${title}`);
            const proposedUri = vscode.Uri.parse(`untitled:Proposed - ${title}`);

            // Open documents
            const originalDoc = await vscode.workspace.openTextDocument({
                content: originalContent,
                language: 'plaintext'
            });
            
            const proposedDoc = await vscode.workspace.openTextDocument({
                content: proposedContent,
                language: 'plaintext'
            });

            // Show diff
            await vscode.commands.executeCommand(
                'vscode.diff',
                originalDoc.uri,
                proposedDoc.uri,
                title
            );
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to show diff: ${error}`);
        }
    }

    /**
     * Generate HTML for the diff webview
     */
    private generateDiffHTML(
        originalContent: string,
        proposedContent: string,
        title: string,
        options: DiffViewerOptions
    ): string {
        const diffHtml = this.generateDiffView(originalContent, proposedContent);
        
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>${title}</title>
                <style>
                    body {
                        font-family: var(--vscode-editor-font-family);
                        font-size: var(--vscode-editor-font-size);
                        color: var(--vscode-foreground);
                        background-color: var(--vscode-editor-background);
                        margin: 0;
                        padding: 20px;
                    }
                    
                    .diff-container {
                        display: flex;
                        flex-direction: column;
                        height: 100vh;
                    }
                    
                    .diff-header {
                        background: var(--vscode-editor-inactiveSelectionBackground);
                        padding: 10px 15px;
                        border-bottom: 1px solid var(--vscode-panel-border);
                        font-weight: bold;
                    }
                    
                    .diff-content {
                        display: flex;
                        flex: 1;
                        min-height: 0;
                    }
                    
                    .diff-side {
                        flex: 1;
                        display: flex;
                        flex-direction: column;
                        border-right: 1px solid var(--vscode-panel-border);
                    }
                    
                    .diff-side:last-child {
                        border-right: none;
                    }
                    
                    .side-header {
                        background: var(--vscode-titleBar-inactiveBackground);
                        padding: 8px 15px;
                        font-weight: bold;
                        text-align: center;
                        border-bottom: 1px solid var(--vscode-panel-border);
                    }
                    
                    .side-content {
                        flex: 1;
                        overflow: auto;
                        padding: 10px;
                        white-space: pre-wrap;
                        font-family: var(--vscode-editor-font-family);
                        background: var(--vscode-textCodeBlock-background);
                    }
                    
                    .line-numbers {
                        background: var(--vscode-editorLineNumber-background);
                        color: var(--vscode-editorLineNumber-foreground);
                        padding: 0 8px;
                        text-align: right;
                        min-width: 40px;
                        user-select: none;
                        border-right: 1px solid var(--vscode-panel-border);
                    }
                    
                    .diff-line {
                        display: flex;
                        align-items: flex-start;
                        min-height: 1.2em;
                        padding: 0;
                        margin: 0;
                    }
                    
                    .diff-line.added {
                        background-color: var(--vscode-diffEditor-insertedTextBackground, rgba(0, 255, 0, 0.1));
                    }
                    
                    .diff-line.removed {
                        background-color: var(--vscode-diffEditor-removedTextBackground, rgba(255, 0, 0, 0.1));
                    }
                    
                    .line-content {
                        flex: 1;
                        padding: 0 8px;
                        word-break: break-all;
                    }
                    
                    .unified-diff {
                        font-family: var(--vscode-editor-font-family);
                        background: var(--vscode-textCodeBlock-background);
                        padding: 15px;
                        overflow: auto;
                        white-space: pre-wrap;
                        border: 1px solid var(--vscode-panel-border);
                    }
                    
                    .diff-stats {
                        background: var(--vscode-badge-background);
                        color: var(--vscode-badge-foreground);
                        padding: 5px 10px;
                        margin-bottom: 10px;
                        border-radius: 3px;
                        font-size: 0.9em;
                    }
                    
                    .controls {
                        padding: 10px;
                        text-align: center;
                        border-top: 1px solid var(--vscode-panel-border);
                        background: var(--vscode-editor-inactiveSelectionBackground);
                    }
                    
                    .btn {
                        padding: 6px 12px;
                        margin: 0 5px;
                        border: 1px solid var(--vscode-button-border);
                        border-radius: 3px;
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        cursor: pointer;
                        font-size: 12px;
                    }
                    
                    .btn:hover {
                        background: var(--vscode-button-hoverBackground);
                    }
                </style>
            </head>
            <body>
                <div class="diff-container">
                    <div class="diff-header">${title}</div>
                    
                    <div class="diff-content">
                        <div class="diff-side">
                            <div class="side-header">Original</div>
                            <div class="side-content">${this.escapeHtml(originalContent)}</div>
                        </div>
                        
                        <div class="diff-side">
                            <div class="side-header">Proposed</div>
                            <div class="side-content">${this.escapeHtml(proposedContent)}</div>
                        </div>
                    </div>
                    
                    <div class="controls">
                        <button class="btn" onclick="switchToUnified()">Unified View</button>
                        <button class="btn" onclick="switchToSideBySide()">Side-by-Side</button>
                        <button class="btn" onclick="copyToClipboard('original')">Copy Original</button>
                        <button class="btn" onclick="copyToClipboard('proposed')">Copy Proposed</button>
                    </div>
                </div>
                
                <script>
                    const vscode = acquireVsCodeApi();
                    
                    function switchToUnified() {
                        // Implementation for unified diff view
                        showUnifiedDiff();
                    }
                    
                    function switchToSideBySide() {
                        // Implementation for side-by-side view
                        showSideBySideDiff();
                    }
                    
                    function copyToClipboard(type) {
                        vscode.postMessage({
                            command: 'copy',
                            type: type
                        });
                    }
                    
                    function showUnifiedDiff() {
                        const diffContent = document.querySelector('.diff-content');
                        const originalContent = ${JSON.stringify(originalContent)};
                        const proposedContent = ${JSON.stringify(proposedContent)};
                        
                        const unifiedDiff = generateUnifiedDiff(originalContent, proposedContent);
                        
                        diffContent.innerHTML = '<div class="unified-diff">' + unifiedDiff + '</div>';
                    }
                    
                    function showSideBySideDiff() {
                        const diffContent = document.querySelector('.diff-content');
                        diffContent.innerHTML = \`
                            <div class="diff-side">
                                <div class="side-header">Original</div>
                                <div class="side-content">${this.escapeHtml(originalContent)}</div>
                            </div>
                            <div class="diff-side">
                                <div class="side-header">Proposed</div>
                                <div class="side-content">${this.escapeHtml(proposedContent)}</div>
                            </div>
                        \`;
                    }
                    
                    function generateUnifiedDiff(original, proposed) {
                        const originalLines = original.split('\\n');
                        const proposedLines = proposed.split('\\n');
                        
                        let diffOutput = '';
                        let i = 0, j = 0;
                        
                        while (i < originalLines.length || j < proposedLines.length) {
                            if (i >= originalLines.length) {
                                diffOutput += '+' + (proposedLines[j] || '') + '\\n';
                                j++;
                            } else if (j >= proposedLines.length) {
                                diffOutput += '-' + (originalLines[i] || '') + '\\n';
                                i++;
                            } else if (originalLines[i] === proposedLines[j]) {
                                diffOutput += ' ' + originalLines[i] + '\\n';
                                i++;
                                j++;
                            } else {
                                diffOutput += '-' + originalLines[i] + '\\n';
                                diffOutput += '+' + proposedLines[j] + '\\n';
                                i++;
                                j++;
                            }
                        }
                        
                        return diffOutput;
                    }
                </script>
            </body>
            </html>
        `;
    }

    /**
     * Generate a simple diff view
     */
    private generateDiffView(originalContent: string, proposedContent: string): string {
        const originalLines = originalContent.split('\n');
        const proposedLines = proposedContent.split('\n');
        
        // Simple line-by-line comparison
        const maxLines = Math.max(originalLines.length, proposedLines.length);
        let diffHtml = '';
        
        for (let i = 0; i < maxLines; i++) {
            const originalLine = originalLines[i] || '';
            const proposedLine = proposedLines[i] || '';
            
            if (originalLine !== proposedLine) {
                if (originalLine && !proposedLine) {
                    diffHtml += `<div class="diff-line removed">${this.escapeHtml(originalLine)}</div>`;
                } else if (!originalLine && proposedLine) {
                    diffHtml += `<div class="diff-line added">${this.escapeHtml(proposedLine)}</div>`;
                } else {
                    diffHtml += `<div class="diff-line removed">${this.escapeHtml(originalLine)}</div>`;
                    diffHtml += `<div class="diff-line added">${this.escapeHtml(proposedLine)}</div>`;
                }
            } else {
                diffHtml += `<div class="diff-line">${this.escapeHtml(originalLine)}</div>`;
            }
        }
        
        return diffHtml;
    }

    /**
     * Escape HTML for safe display
     */
    private escapeHtml(text: string): string {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Calculate diff statistics
     */
    calculateDiffStats(originalContent: string, proposedContent: string): {
        linesAdded: number;
        linesRemoved: number;
        linesModified: number;
        totalChanges: number;
    } {
        const originalLines = originalContent.split('\n');
        const proposedLines = proposedContent.split('\n');
        
        let linesAdded = 0;
        let linesRemoved = 0;
        let linesModified = 0;
        
        const maxLines = Math.max(originalLines.length, proposedLines.length);
        
        for (let i = 0; i < maxLines; i++) {
            const originalLine = originalLines[i];
            const proposedLine = proposedLines[i];
            
            if (originalLine === undefined && proposedLine !== undefined) {
                linesAdded++;
            } else if (originalLine !== undefined && proposedLine === undefined) {
                linesRemoved++;
            } else if (originalLine !== proposedLine) {
                linesModified++;
            }
        }
        
        return {
            linesAdded,
            linesRemoved,
            linesModified,
            totalChanges: linesAdded + linesRemoved + linesModified
        };
    }
}
