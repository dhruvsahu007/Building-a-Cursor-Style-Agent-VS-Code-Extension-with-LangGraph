"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApprovalManager = void 0;
const vscode = require("vscode");
const diffViewer_1 = require("../ui/diffViewer");
class ApprovalManager {
    constructor(context) {
        this.pendingRequests = new Map();
        // Event emitters for UI updates
        this.onApprovalRequestedEmitter = new vscode.EventEmitter();
        this.onApprovalCompletedEmitter = new vscode.EventEmitter();
        this.onApprovalRequested = this.onApprovalRequestedEmitter.event;
        this.onApprovalCompleted = this.onApprovalCompletedEmitter.event;
        this.context = context;
        this.diffViewer = new diffViewer_1.DiffViewer();
        // Set context for UI visibility
        vscode.commands.executeCommand('setContext', 'cursor-agent.hasPendingApprovals', false);
    }
    /**
     * Request approval for a pending edit
     */
    async requestApproval(pendingEdit) {
        const request = {
            id: this.generateRequestId(),
            pendingEdit,
            timestamp: new Date(),
            status: 'pending'
        };
        this.pendingRequests.set(request.id, request);
        this.updatePendingApprovalsContext();
        // Emit event for UI updates
        this.onApprovalRequestedEmitter.fire(request);
        // Check configuration for approval method
        const config = vscode.workspace.getConfiguration('cursor-agent');
        const showDiffPreview = config.get('showDiffPreview', true);
        if (showDiffPreview) {
            return this.showApprovalWithDiff(request);
        }
        else {
            return this.showQuickApproval(request);
        }
    }
    /**
     * Show approval dialog with diff preview
     */
    async showApprovalWithDiff(request) {
        const { pendingEdit } = request;
        try {
            // Show diff in webview panel
            const diffPanel = await this.diffViewer.showDiff(pendingEdit.originalContent || '', pendingEdit.proposedContent || '', `Approval Required: ${pendingEdit.operation.description}`);
            // Create approval interface
            const approvalHtml = this.generateApprovalHTML(request);
            // Show approval modal
            const choice = await vscode.window.showInformationMessage(`Approve changes to ${pendingEdit.editor.document.fileName}?\n\n${pendingEdit.operation.description}`, { modal: true }, 'View Diff', 'Approve', 'Reject');
            if (choice === 'View Diff') {
                // User wants to see diff, show it and ask again
                await this.diffViewer.showDiff(pendingEdit.originalContent || '', pendingEdit.proposedContent || '', `Review Changes: ${pendingEdit.operation.description}`);
                // Ask again after showing diff
                const finalChoice = await vscode.window.showInformationMessage('After reviewing the diff, do you approve these changes?', { modal: true }, 'Approve', 'Reject');
                return this.processApprovalChoice(request, finalChoice === 'Approve');
            }
            else {
                return this.processApprovalChoice(request, choice === 'Approve');
            }
        }
        catch (error) {
            vscode.window.showErrorMessage(`Error showing approval dialog: ${error}`);
            return false;
        }
    }
    /**
     * Show quick approval dialog without diff
     */
    async showQuickApproval(request) {
        const { pendingEdit } = request;
        const choice = await vscode.window.showWarningMessage(`Approve operation: ${pendingEdit.operation.description}?`, { modal: true }, 'Approve', 'Reject', 'Show Details');
        if (choice === 'Show Details') {
            // Show detailed information
            const details = this.generateOperationDetails(pendingEdit);
            const detailChoice = await vscode.window.showInformationMessage(details, { modal: true }, 'Approve', 'Reject');
            return this.processApprovalChoice(request, detailChoice === 'Approve');
        }
        else {
            return this.processApprovalChoice(request, choice === 'Approve');
        }
    }
    /**
     * Process the approval choice
     */
    processApprovalChoice(request, approved) {
        if (approved) {
            request.status = 'approved';
            request.approver = 'user'; // In a real implementation, this could be the actual user ID
            request.approvalTimestamp = new Date();
            vscode.window.showInformationMessage('Changes approved and will be applied');
        }
        else {
            request.status = 'rejected';
            request.approver = 'user';
            request.approvalTimestamp = new Date();
            request.reason = 'User rejected the changes';
            vscode.window.showInformationMessage('Changes rejected');
        }
        // Clean up
        this.pendingRequests.delete(request.id);
        this.updatePendingApprovalsContext();
        // Emit completion event
        this.onApprovalCompletedEmitter.fire(request);
        return approved;
    }
    /**
     * Generate operation details string
     */
    generateOperationDetails(pendingEdit) {
        const { operation, editor } = pendingEdit;
        const fileName = editor.document.fileName.split(/[\\\/]/).pop();
        let details = `Operation: ${operation.type.toUpperCase()}\n`;
        details += `File: ${fileName}\n`;
        details += `Description: ${operation.description}\n`;
        if (operation.position instanceof vscode.Range) {
            details += `Location: Lines ${operation.position.start.line + 1}-${operation.position.end.line + 1}\n`;
        }
        else if (operation.position instanceof vscode.Position) {
            details += `Location: Line ${operation.position.line + 1}, Column ${operation.position.character + 1}\n`;
        }
        if (operation.isDestructive) {
            details += `⚠️ WARNING: This is a destructive operation!\n`;
        }
        if (pendingEdit.originalContent) {
            details += `\nOriginal content:\n${pendingEdit.originalContent.substring(0, 200)}${pendingEdit.originalContent.length > 200 ? '...' : ''}\n`;
        }
        if (pendingEdit.proposedContent) {
            details += `\nProposed content:\n${pendingEdit.proposedContent.substring(0, 200)}${pendingEdit.proposedContent.length > 200 ? '...' : ''}\n`;
        }
        return details;
    }
    /**
     * Generate approval HTML for webview
     */
    generateApprovalHTML(request) {
        const { pendingEdit } = request;
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Approval Required</title>
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        padding: 20px;
                        color: var(--vscode-foreground);
                        background-color: var(--vscode-editor-background);
                    }
                    .approval-container {
                        max-width: 800px;
                        margin: 0 auto;
                    }
                    .operation-info {
                        background: var(--vscode-editor-inactiveSelectionBackground);
                        padding: 15px;
                        border-radius: 5px;
                        margin-bottom: 20px;
                    }
                    .content-preview {
                        background: var(--vscode-textCodeBlock-background);
                        padding: 10px;
                        border-radius: 3px;
                        font-family: var(--vscode-editor-font-family);
                        font-size: var(--vscode-editor-font-size);
                        margin: 10px 0;
                        white-space: pre-wrap;
                        overflow-x: auto;
                    }
                    .actions {
                        text-align: center;
                        margin-top: 20px;
                    }
                    .btn {
                        padding: 8px 16px;
                        margin: 0 10px;
                        border: none;
                        border-radius: 3px;
                        cursor: pointer;
                        font-size: 14px;
                    }
                    .btn-approve {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                    }
                    .btn-reject {
                        background: var(--vscode-inputValidation-errorBackground);
                        color: var(--vscode-inputValidation-errorForeground);
                    }
                    .warning {
                        color: var(--vscode-editorWarning-foreground);
                        font-weight: bold;
                    }
                </style>
            </head>
            <body>
                <div class="approval-container">
                    <h1>Approval Required</h1>
                    <div class="operation-info">
                        <h3>${pendingEdit.operation.description}</h3>
                        <p><strong>File:</strong> ${pendingEdit.editor.document.fileName}</p>
                        <p><strong>Operation:</strong> ${pendingEdit.operation.type.toUpperCase()}</p>
                        ${pendingEdit.operation.isDestructive ? '<p class="warning">⚠️ WARNING: This is a destructive operation!</p>' : ''}
                    </div>
                    
                    ${pendingEdit.originalContent ? `
                    <div>
                        <h4>Original Content:</h4>
                        <div class="content-preview">${this.escapeHtml(pendingEdit.originalContent)}</div>
                    </div>
                    ` : ''}
                    
                    ${pendingEdit.proposedContent ? `
                    <div>
                        <h4>Proposed Content:</h4>
                        <div class="content-preview">${this.escapeHtml(pendingEdit.proposedContent)}</div>
                    </div>
                    ` : ''}
                    
                    <div class="actions">
                        <button class="btn btn-approve" onclick="approve()">Approve</button>
                        <button class="btn btn-reject" onclick="reject()">Reject</button>
                    </div>
                </div>
                
                <script>
                    const vscode = acquireVsCodeApi();
                    
                    function approve() {
                        vscode.postMessage({ command: 'approve', requestId: '${request.id}' });
                    }
                    
                    function reject() {
                        vscode.postMessage({ command: 'reject', requestId: '${request.id}' });
                    }
                </script>
            </body>
            </html>
        `;
    }
    /**
     * Escape HTML for safe display
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    /**
     * Get all pending approval requests
     */
    getPendingRequests() {
        return Array.from(this.pendingRequests.values());
    }
    /**
     * Approve a request by ID
     */
    async approveRequest(requestId) {
        const request = this.pendingRequests.get(requestId);
        if (!request) {
            return false;
        }
        return this.processApprovalChoice(request, true);
    }
    /**
     * Reject a request by ID
     */
    async rejectRequest(requestId, reason) {
        const request = this.pendingRequests.get(requestId);
        if (!request) {
            return false;
        }
        if (reason) {
            request.reason = reason;
        }
        return this.processApprovalChoice(request, false);
    }
    /**
     * Clear expired requests
     */
    clearExpiredRequests(expirationMinutes = 60) {
        const now = new Date();
        const expired = [];
        for (const [id, request] of this.pendingRequests) {
            const ageMinutes = (now.getTime() - request.timestamp.getTime()) / (1000 * 60);
            if (ageMinutes > expirationMinutes) {
                request.status = 'expired';
                expired.push(id);
            }
        }
        expired.forEach(id => {
            this.pendingRequests.delete(id);
        });
        if (expired.length > 0) {
            this.updatePendingApprovalsContext();
            vscode.window.showInformationMessage(`Cleared ${expired.length} expired approval requests`);
        }
    }
    /**
     * Update VS Code context for UI visibility
     */
    updatePendingApprovalsContext() {
        const hasPending = this.pendingRequests.size > 0;
        vscode.commands.executeCommand('setContext', 'cursor-agent.hasPendingApprovals', hasPending);
    }
    /**
     * Generate unique request ID
     */
    generateRequestId() {
        return `approval_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    /**
     * Dispose of resources
     */
    dispose() {
        this.onApprovalRequestedEmitter.dispose();
        this.onApprovalCompletedEmitter.dispose();
    }
}
exports.ApprovalManager = ApprovalManager;
//# sourceMappingURL=approvalManager.js.map