import * as vscode from 'vscode';
import { ApprovalManager, ApprovalRequest } from '../hil/approvalManager';

export class ApprovalCenterProvider implements vscode.TreeDataProvider<ApprovalItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<ApprovalItem | undefined | null | void> = new vscode.EventEmitter<ApprovalItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<ApprovalItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private approvalManager: ApprovalManager) {
        // Listen to approval updates
        this.approvalManager.onApprovalRequested(() => {
            this.refresh();
        });
        
        this.approvalManager.onApprovalCompleted(() => {
            this.refresh();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ApprovalItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: ApprovalItem): Promise<ApprovalItem[]> {
        if (!element) {
            // Root level - show pending approvals
            const pendingRequests = this.approvalManager.getPendingRequests();
            
            if (pendingRequests.length === 0) {
                return Promise.resolve([new ApprovalItem(
                    'No pending approvals',
                    vscode.TreeItemCollapsibleState.None,
                    'empty'
                )]);
            }
            
            return Promise.resolve(pendingRequests.map(request =>
                new ApprovalItem(
                    `${this.getRequestStatusIcon(request)} ${request.pendingEdit.operation.description}`,
                    vscode.TreeItemCollapsibleState.Collapsed,
                    'approval',
                    request
                )
            ));
        } else if (element.type === 'approval' && element.request) {
            // Show approval details
            const request = element.request;
            const items: ApprovalItem[] = [];
            
            items.push(new ApprovalItem(
                `File: ${this.getFileName(request.pendingEdit.editor.document.fileName)}`,
                vscode.TreeItemCollapsibleState.None,
                'detail'
            ));
            
            items.push(new ApprovalItem(
                `Operation: ${request.pendingEdit.operation.type.toUpperCase()}`,
                vscode.TreeItemCollapsibleState.None,
                'detail'
            ));
            
            items.push(new ApprovalItem(
                `Time: ${request.timestamp.toLocaleTimeString()}`,
                vscode.TreeItemCollapsibleState.None,
                'detail'
            ));
            
            if (request.pendingEdit.operation.isDestructive) {
                items.push(new ApprovalItem(
                    '⚠️ Destructive Operation',
                    vscode.TreeItemCollapsibleState.None,
                    'warning'
                ));
            }
            
            return Promise.resolve(items);
        }

        return Promise.resolve([]);
    }

    private getRequestStatusIcon(request: ApprovalRequest): string {
        switch (request.status) {
            case 'pending': return '⏳';
            case 'approved': return '✅';
            case 'rejected': return '❌';
            case 'expired': return '⏰';
            default: return '❓';
        }
    }

    private getFileName(fullPath: string): string {
        return fullPath.split(/[\\\/]/).pop() || fullPath;
    }
}

export class ApprovalItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly type: 'approval' | 'detail' | 'warning' | 'empty',
        public readonly request?: ApprovalRequest
    ) {
        super(label, collapsibleState);

        this.tooltip = this.getTooltip();
        this.description = this.getDescription();
        this.contextValue = type;

        if (type === 'approval' && this.request) {
            this.command = {
                command: 'cursor-agent.showApprovalDetails',
                title: 'Show Approval Details',
                arguments: [this.request]
            };
        }
    }

    private getTooltip(): string {
        if (this.type === 'approval' && this.request) {
            const request = this.request;
            let tooltip = `Operation: ${request.pendingEdit.operation.description}\n`;
            tooltip += `File: ${request.pendingEdit.editor.document.fileName}\n`;
            tooltip += `Status: ${request.status}\n`;
            tooltip += `Requested: ${request.timestamp.toLocaleString()}`;
            
            if (request.pendingEdit.operation.isDestructive) {
                tooltip += '\n⚠️ This is a destructive operation!';
            }
            
            return tooltip;
        }
        
        return this.label;
    }

    private getDescription(): string {
        if (this.type === 'approval' && this.request) {
            const timeDiff = Date.now() - this.request.timestamp.getTime();
            const minutes = Math.floor(timeDiff / 60000);
            
            if (minutes < 1) {
                return 'just now';
            } else if (minutes < 60) {
                return `${minutes}m ago`;
            } else {
                const hours = Math.floor(minutes / 60);
                return `${hours}h ago`;
            }
        }
        
        return '';
    }

    iconPath = this.getIconPath();

    private getIconPath(): vscode.ThemeIcon | undefined {
        switch (this.type) {
            case 'approval':
                if (this.request?.pendingEdit.operation.isDestructive) {
                    return new vscode.ThemeIcon('warning', new vscode.ThemeColor('charts.red'));
                }
                return new vscode.ThemeIcon('check', new vscode.ThemeColor('charts.yellow'));
            case 'detail':
                return new vscode.ThemeIcon('info');
            case 'warning':
                return new vscode.ThemeIcon('warning', new vscode.ThemeColor('charts.red'));
            default:
                return undefined;
        }
    }
}

export class ApprovalCenterWebview {
    private panel: vscode.WebviewPanel | undefined;
    private approvalManager: ApprovalManager;

    constructor(approvalManager: ApprovalManager) {
        this.approvalManager = approvalManager;
    }

    show(): void {
        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.Two);
            return;
        }

        this.panel = vscode.window.createWebviewPanel(
            'approvalCenter',
            'Approval Center',
            vscode.ViewColumn.Two,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        this.panel.webview.html = this.generateHTML();

        // Handle messages from webview
        this.panel.webview.onDidReceiveMessage((message: any) => {
            switch (message.command) {
                case 'approve':
                    this.approvalManager.approveRequest(message.requestId);
                    this.updateWebview();
                    break;
                case 'reject':
                    this.approvalManager.rejectRequest(message.requestId, message.reason);
                    this.updateWebview();
                    break;
                case 'refresh':
                    this.updateWebview();
                    break;
            }
        });

        this.panel.onDidDispose(() => {
            this.panel = undefined;
        });

        // Listen to approval updates and refresh webview
        this.approvalManager.onApprovalRequested(() => {
            this.updateWebview();
        });

        this.approvalManager.onApprovalCompleted(() => {
            this.updateWebview();
        });
    }

    private updateWebview(): void {
        if (this.panel) {
            this.panel.webview.html = this.generateHTML();
        }
    }

    private generateHTML(): string {
        const pendingRequests = this.approvalManager.getPendingRequests();

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Approval Center</title>
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        padding: 20px;
                        color: var(--vscode-foreground);
                        background-color: var(--vscode-editor-background);
                    }
                    
                    .header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 20px;
                        padding-bottom: 10px;
                        border-bottom: 1px solid var(--vscode-panel-border);
                    }
                    
                    .approval-item {
                        background: var(--vscode-editor-inactiveSelectionBackground);
                        border: 1px solid var(--vscode-panel-border);
                        border-radius: 5px;
                        margin-bottom: 15px;
                        padding: 15px;
                    }
                    
                    .approval-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-start;
                        margin-bottom: 10px;
                    }
                    
                    .approval-title {
                        font-weight: bold;
                        font-size: 16px;
                        margin-bottom: 5px;
                    }
                    
                    .approval-meta {
                        color: var(--vscode-descriptionForeground);
                        font-size: 12px;
                    }
                    
                    .approval-actions {
                        display: flex;
                        gap: 10px;
                        margin-top: 10px;
                    }
                    
                    .btn {
                        padding: 6px 12px;
                        border: none;
                        border-radius: 3px;
                        cursor: pointer;
                        font-size: 12px;
                    }
                    
                    .btn-approve {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                    }
                    
                    .btn-reject {
                        background: var(--vscode-inputValidation-errorBackground);
                        color: var(--vscode-inputValidation-errorForeground);
                    }
                    
                    .btn-details {
                        background: var(--vscode-badge-background);
                        color: var(--vscode-badge-foreground);
                    }
                    
                    .btn:hover {
                        opacity: 0.8;
                    }
                    
                    .warning {
                        color: var(--vscode-editorWarning-foreground);
                        background: var(--vscode-editorWarning-background);
                        padding: 5px 10px;
                        border-radius: 3px;
                        margin: 5px 0;
                        font-size: 12px;
                    }
                    
                    .empty-state {
                        text-align: center;
                        color: var(--vscode-descriptionForeground);
                        margin: 50px 0;
                    }
                    
                    .stats {
                        background: var(--vscode-textCodeBlock-background);
                        padding: 10px;
                        border-radius: 3px;
                        margin-bottom: 20px;
                        font-size: 14px;
                    }
                    
                    .refresh-btn {
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                        border: 1px solid var(--vscode-button-border);
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1>Approval Center</h1>
                    <button class="btn refresh-btn" onclick="refresh()">
                        🔄 Refresh
                    </button>
                </div>
                
                <div class="stats">
                    <strong>Pending Approvals:</strong> ${pendingRequests.length}
                </div>
                
                ${pendingRequests.length === 0 ? `
                    <div class="empty-state">
                        <h3>🎉 No pending approvals</h3>
                        <p>All operations have been reviewed.</p>
                    </div>
                ` : pendingRequests.map(request => this.generateApprovalItemHTML(request)).join('')}
                
                <script>
                    const vscode = acquireVsCodeApi();
                    
                    function approve(requestId) {
                        vscode.postMessage({
                            command: 'approve',
                            requestId: requestId
                        });
                    }
                    
                    function reject(requestId) {
                        const reason = prompt('Reason for rejection (optional):');
                        vscode.postMessage({
                            command: 'reject',
                            requestId: requestId,
                            reason: reason || 'No reason provided'
                        });
                    }
                    
                    function refresh() {
                        vscode.postMessage({ command: 'refresh' });
                    }
                    
                    function showDetails(requestId) {
                        // Implementation for showing detailed diff
                        vscode.postMessage({
                            command: 'showDetails',
                            requestId: requestId
                        });
                    }
                </script>
            </body>
            </html>
        `;
    }

    private generateApprovalItemHTML(request: ApprovalRequest): string {
        const timeDiff = Date.now() - request.timestamp.getTime();
        const minutes = Math.floor(timeDiff / 60000);
        const timeAgo = minutes < 1 ? 'just now' : 
                       minutes < 60 ? `${minutes}m ago` : 
                       `${Math.floor(minutes / 60)}h ago`;

        const fileName = request.pendingEdit.editor.document.fileName.split(/[\\\/]/).pop();

        return `
            <div class="approval-item">
                <div class="approval-header">
                    <div>
                        <div class="approval-title">
                            ${request.pendingEdit.operation.description}
                        </div>
                        <div class="approval-meta">
                            File: ${fileName} • ${request.pendingEdit.operation.type.toUpperCase()} • ${timeAgo}
                        </div>
                    </div>
                </div>
                
                ${request.pendingEdit.operation.isDestructive ? 
                    '<div class="warning">⚠️ This is a destructive operation that cannot be undone!</div>' : 
                    ''
                }
                
                <div class="approval-actions">
                    <button class="btn btn-approve" onclick="approve('${request.id}')">
                        ✅ Approve
                    </button>
                    <button class="btn btn-reject" onclick="reject('${request.id}')">
                        ❌ Reject
                    </button>
                    <button class="btn btn-details" onclick="showDetails('${request.id}')">
                        👁️ View Diff
                    </button>
                </div>
            </div>
        `;
    }
}
