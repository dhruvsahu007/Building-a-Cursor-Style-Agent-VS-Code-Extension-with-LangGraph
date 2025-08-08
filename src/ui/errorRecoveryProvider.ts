import * as vscode from 'vscode';
import { ErrorRecoveryManager, RecoveryPlan, ErrorRecoveryStep } from '../core/errorRecoveryManager';
import { EventEmitter } from 'events';

export interface ErrorRecoveryItem {
    id: string;
    type: 'plan' | 'step' | 'error';
    label: string;
    description?: string;
    data: RecoveryPlan | ErrorRecoveryStep | Error;
    severity?: 'low' | 'medium' | 'high';
    status?: 'pending' | 'running' | 'completed' | 'failed';
}

export class ErrorRecoveryProvider implements vscode.TreeDataProvider<ErrorRecoveryItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<ErrorRecoveryItem | undefined | null | void> = new vscode.EventEmitter<ErrorRecoveryItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<ErrorRecoveryItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private recoveryPlans: RecoveryPlan[] = [];
    private currentErrors: Error[] = [];
    private activeSession?: { plan: RecoveryPlan; currentStep: number };

    constructor(private errorRecoveryManager: ErrorRecoveryManager) {
        // Listen for error recovery events
        this.errorRecoveryManager.on('errorAnalyzed', (data: { errorContext: any; suggestedPlans: RecoveryPlan[] }) => {
            this.recoveryPlans = data.suggestedPlans;
            this.refresh();
        });

        this.errorRecoveryManager.on('recoveryStepCompleted', (data: { step: ErrorRecoveryStep; stepIndex: number; plan: RecoveryPlan }) => {
            this.activeSession = { plan: data.plan, currentStep: data.stepIndex + 1 };
            this.refresh();
        });

        this.errorRecoveryManager.on('recoveryPlanCompleted', () => {
            this.activeSession = undefined;
            this.refresh();
        });

        this.errorRecoveryManager.on('recoveryPlanCancelled', () => {
            this.activeSession = undefined;
            this.refresh();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ErrorRecoveryItem): vscode.TreeItem {
        const collapsibleState = element.type === 'plan' ? 
            vscode.TreeItemCollapsibleState.Expanded : 
            vscode.TreeItemCollapsibleState.None;

        const item = new vscode.TreeItem(element.label, collapsibleState);
        
        // Set icon based on type and status
        switch (element.type) {
            case 'plan':
                if (element.status === 'running') {
                    item.iconPath = new vscode.ThemeIcon('loading~spin', new vscode.ThemeColor('charts.blue'));
                } else if (element.status === 'completed') {
                    item.iconPath = new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
                } else if (element.status === 'failed') {
                    item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
                } else {
                    item.iconPath = new vscode.ThemeIcon('tools', new vscode.ThemeColor('charts.orange'));
                }
                break;
            case 'step':
                const step = element.data as ErrorRecoveryStep;
                if (element.status === 'running') {
                    item.iconPath = new vscode.ThemeIcon('loading~spin', new vscode.ThemeColor('charts.blue'));
                } else if (element.status === 'completed') {
                    item.iconPath = new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
                } else if (element.status === 'failed') {
                    item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
                } else {
                    // Set icon based on severity
                    switch (step.severity) {
                        case 'high':
                            item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('testing.iconErrored'));
                            break;
                        case 'medium':
                            item.iconPath = new vscode.ThemeIcon('info', new vscode.ThemeColor('charts.orange'));
                            break;
                        case 'low':
                            item.iconPath = new vscode.ThemeIcon('circle-outline', new vscode.ThemeColor('charts.blue'));
                            break;
                    }
                }
                break;
            case 'error':
                item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
                break;
        }

        // Set description and tooltip
        if (element.type === 'plan') {
            const plan = element.data as RecoveryPlan;
            item.description = `${plan.steps.length} steps • ${Math.round(plan.estimatedTime / 1000)}s • ${Math.round(plan.successRate * 100)}% success`;
            
            item.tooltip = new vscode.MarkdownString()
                .appendMarkdown(`**${plan.title}**\\n\\n`)
                .appendMarkdown(`${plan.description}\\n\\n`)
                .appendMarkdown(`**Steps:** ${plan.steps.length}\\n`)
                .appendMarkdown(`**Estimated Time:** ${Math.round(plan.estimatedTime / 1000)} seconds\\n`)
                .appendMarkdown(`**Success Rate:** ${Math.round(plan.successRate * 100)}%\\n`);
        } else if (element.type === 'step') {
            const step = element.data as ErrorRecoveryStep;
            item.description = `${step.severity} • ${step.category}`;
            
            item.tooltip = new vscode.MarkdownString()
                .appendMarkdown(`**${step.description}**\\n\\n`)
                .appendMarkdown(`**Severity:** ${step.severity}\\n`)
                .appendMarkdown(`**Category:** ${step.category}\\n`);
            
            if (step.command) {
                item.tooltip.appendMarkdown(`**Command:** \`${step.command}\`\\n`);
            }
        } else if (element.type === 'error') {
            const error = element.data as Error;
            item.description = error.message.slice(0, 50) + (error.message.length > 50 ? '...' : '');
            item.tooltip = error.message;
        }

        // Set context value for commands
        item.contextValue = `errorRecovery_${element.type}`;

        // Set command for execution
        if (element.type === 'plan') {
            item.command = {
                command: 'cursor-agent.executeRecoveryPlan',
                title: 'Execute Recovery Plan',
                arguments: [element.data as RecoveryPlan]
            };
        }

        return item;
    }

    getChildren(element?: ErrorRecoveryItem): Thenable<ErrorRecoveryItem[]> {
        if (!element) {
            // Root level - show recovery plans and current errors
            const items: ErrorRecoveryItem[] = [];
            
            // Add current errors
            for (const error of this.currentErrors) {
                items.push({
                    id: `error_${Date.now()}_${Math.random()}`,
                    type: 'error',
                    label: error.name || 'Error',
                    description: error.message,
                    data: error
                });
            }
            
            // Add recovery plans
            for (const plan of this.recoveryPlans) {
                const status = this.activeSession?.plan.id === plan.id ? 'running' : 'pending';
                items.push({
                    id: plan.id,
                    type: 'plan',
                    label: plan.title,
                    description: plan.description,
                    data: plan,
                    status: status
                });
            }
            
            return Promise.resolve(items);
        } else if (element.type === 'plan') {
            // Show steps for the selected plan
            const plan = element.data as RecoveryPlan;
            const items: ErrorRecoveryItem[] = [];
            
            for (let i = 0; i < plan.steps.length; i++) {
                const step = plan.steps[i];
                let status: 'pending' | 'running' | 'completed' | 'failed' = 'pending';
                
                if (this.activeSession?.plan.id === plan.id) {
                    if (i < this.activeSession.currentStep) {
                        status = 'completed';
                    } else if (i === this.activeSession.currentStep) {
                        status = 'running';
                    }
                }
                
                items.push({
                    id: step.id,
                    type: 'step',
                    label: step.description,
                    data: step,
                    severity: step.severity,
                    status: status
                });
            }
            
            return Promise.resolve(items);
        }
        
        return Promise.resolve([]);
    }

    addError(error: Error): void {
        this.currentErrors.push(error);
        this.refresh();
    }

    clearErrors(): void {
        this.currentErrors = [];
        this.refresh();
    }

    updateRecoveryPlans(plans: RecoveryPlan[]): void {
        this.recoveryPlans = plans;
        this.refresh();
    }
}

export class ErrorRecoveryWebview {
    private panel?: vscode.WebviewPanel;

    constructor(private errorRecoveryManager: ErrorRecoveryManager) {}

    show(recoveryPlan: RecoveryPlan): void {
        if (this.panel) {
            this.panel.reveal();
        } else {
            this.panel = vscode.window.createWebviewPanel(
                'errorRecovery',
                'Error Recovery',
                vscode.ViewColumn.One,
                {
                    enableScripts: true,
                    retainContextWhenHidden: true
                }
            );

            this.panel.onDidDispose(() => {
                this.panel = undefined;
            });

            this.panel.webview.onDidReceiveMessage(async (message) => {
                switch (message.command) {
                    case 'executeRecoveryPlan':
                        try {
                            await this.errorRecoveryManager.executeRecoveryPlan(message.planId);
                            this.panel?.webview.postMessage({
                                command: 'recoveryPlanCompleted',
                                success: true
                            });
                        } catch (error) {
                            this.panel?.webview.postMessage({
                                command: 'recoveryPlanCompleted',
                                success: false,
                                error: error instanceof Error ? error.message : String(error)
                            });
                        }
                        break;
                    case 'cancelRecovery':
                        this.errorRecoveryManager.cancelRecovery();
                        break;
                }
            });
        }

        this.panel.webview.html = this.getWebviewContent(recoveryPlan);
    }

    private getWebviewContent(recoveryPlan: RecoveryPlan): string {
        return `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Error Recovery</title>
            <style>
                body {
                    font-family: var(--vscode-font-family);
                    font-size: var(--vscode-font-size);
                    color: var(--vscode-foreground);
                    background-color: var(--vscode-editor-background);
                    padding: 20px;
                    line-height: 1.6;
                }
                .recovery-plan {
                    border: 1px solid var(--vscode-panel-border);
                    border-radius: 8px;
                    padding: 20px;
                    margin-bottom: 20px;
                    background-color: var(--vscode-editor-background);
                }
                .plan-header {
                    margin-bottom: 15px;
                }
                .plan-title {
                    font-size: 1.4em;
                    font-weight: bold;
                    color: var(--vscode-textLink-foreground);
                    margin-bottom: 5px;
                }
                .plan-description {
                    color: var(--vscode-descriptionForeground);
                    margin-bottom: 10px;
                }
                .plan-meta {
                    display: flex;
                    gap: 20px;
                    font-size: 0.9em;
                    color: var(--vscode-descriptionForeground);
                }
                .steps-container {
                    margin: 20px 0;
                }
                .steps-title {
                    font-size: 1.2em;
                    font-weight: bold;
                    margin-bottom: 15px;
                    color: var(--vscode-textLink-foreground);
                }
                .step {
                    border-left: 3px solid var(--vscode-textBlockQuote-border);
                    padding: 10px 15px;
                    margin-bottom: 10px;
                    background-color: var(--vscode-textBlockQuote-background);
                }
                .step-description {
                    font-weight: 500;
                    margin-bottom: 5px;
                }
                .step-meta {
                    display: flex;
                    gap: 15px;
                    font-size: 0.85em;
                    color: var(--vscode-descriptionForeground);
                }
                .step-command {
                    font-family: var(--vscode-editor-font-family);
                    background-color: var(--vscode-textCodeBlock-background);
                    border: 1px solid var(--vscode-panel-border);
                    border-radius: 4px;
                    padding: 8px 12px;
                    margin-top: 8px;
                    font-size: 0.9em;
                }
                .severity-high { border-left-color: var(--vscode-errorForeground); }
                .severity-medium { border-left-color: var(--vscode-notificationsWarningIcon-foreground); }
                .severity-low { border-left-color: var(--vscode-notificationsInfoIcon-foreground); }
                .actions {
                    display: flex;
                    gap: 10px;
                    margin-top: 20px;
                }
                .btn {
                    background-color: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                    border: none;
                    padding: 8px 16px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 0.9em;
                }
                .btn:hover {
                    background-color: var(--vscode-button-hoverBackground);
                }
                .btn-secondary {
                    background-color: var(--vscode-button-secondaryBackground);
                    color: var(--vscode-button-secondaryForeground);
                }
                .btn-secondary:hover {
                    background-color: var(--vscode-button-secondaryHoverBackground);
                }
                .progress {
                    margin: 20px 0;
                    display: none;
                }
                .progress-bar {
                    width: 100%;
                    height: 8px;
                    background-color: var(--vscode-progressBar-background);
                    border-radius: 4px;
                    overflow: hidden;
                }
                .progress-fill {
                    height: 100%;
                    background-color: var(--vscode-progressBar-background);
                    transition: width 0.3s ease;
                    width: 0%;
                }
                .status-message {
                    margin: 10px 0;
                    padding: 10px;
                    border-radius: 4px;
                    display: none;
                }
                .status-success {
                    background-color: var(--vscode-inputValidation-infoBackground);
                    border: 1px solid var(--vscode-inputValidation-infoBorder);
                    color: var(--vscode-inputValidation-infoForeground);
                }
                .status-error {
                    background-color: var(--vscode-inputValidation-errorBackground);
                    border: 1px solid var(--vscode-inputValidation-errorBorder);
                    color: var(--vscode-inputValidation-errorForeground);
                }
            </style>
        </head>
        <body>
            <div class="recovery-plan">
                <div class="plan-header">
                    <div class="plan-title">${recoveryPlan.title}</div>
                    <div class="plan-description">${recoveryPlan.description}</div>
                    <div class="plan-meta">
                        <span>⏱️ Estimated Time: ${Math.round(recoveryPlan.estimatedTime / 1000)}s</span>
                        <span>📊 Success Rate: ${Math.round(recoveryPlan.successRate * 100)}%</span>
                        <span>🔧 Steps: ${recoveryPlan.steps.length}</span>
                    </div>
                </div>

                <div class="steps-container">
                    <div class="steps-title">Recovery Steps</div>
                    ${recoveryPlan.steps.map((step, index) => `
                        <div class="step severity-${step.severity}">
                            <div class="step-description">${index + 1}. ${step.description}</div>
                            <div class="step-meta">
                                <span>Severity: ${step.severity}</span>
                                <span>Category: ${step.category}</span>
                            </div>
                            ${step.command ? `<div class="step-command">$ ${step.command}</div>` : ''}
                        </div>
                    `).join('')}
                </div>

                <div class="progress" id="progress">
                    <div class="progress-bar">
                        <div class="progress-fill" id="progressFill"></div>
                    </div>
                    <div id="progressText">Preparing recovery...</div>
                </div>

                <div class="status-message" id="statusMessage"></div>

                <div class="actions">
                    <button class="btn" id="executeBtn" onclick="executeRecoveryPlan()">
                        🚀 Execute Recovery Plan
                    </button>
                    <button class="btn btn-secondary" id="cancelBtn" onclick="cancelRecovery()" disabled>
                        ❌ Cancel
                    </button>
                </div>
            </div>

            <script>
                const vscode = acquireVsCodeApi();
                let isExecuting = false;

                function executeRecoveryPlan() {
                    if (isExecuting) return;
                    
                    isExecuting = true;
                    document.getElementById('executeBtn').disabled = true;
                    document.getElementById('cancelBtn').disabled = false;
                    document.getElementById('progress').style.display = 'block';
                    
                    vscode.postMessage({
                        command: 'executeRecoveryPlan',
                        planId: '${recoveryPlan.id}'
                    });
                }

                function cancelRecovery() {
                    vscode.postMessage({
                        command: 'cancelRecovery'
                    });
                    
                    isExecuting = false;
                    document.getElementById('executeBtn').disabled = false;
                    document.getElementById('cancelBtn').disabled = true;
                    document.getElementById('progress').style.display = 'none';
                }

                function showStatus(message, type) {
                    const statusEl = document.getElementById('statusMessage');
                    statusEl.textContent = message;
                    statusEl.className = 'status-message status-' + type;
                    statusEl.style.display = 'block';
                }

                function updateProgress(percentage, text) {
                    document.getElementById('progressFill').style.width = percentage + '%';
                    document.getElementById('progressText').textContent = text;
                }

                // Listen for messages from the extension
                window.addEventListener('message', event => {
                    const message = event.data;
                    
                    switch (message.command) {
                        case 'recoveryPlanCompleted':
                            isExecuting = false;
                            document.getElementById('executeBtn').disabled = false;
                            document.getElementById('cancelBtn').disabled = true;
                            document.getElementById('progress').style.display = 'none';
                            
                            if (message.success) {
                                showStatus('✅ Recovery plan completed successfully!', 'success');
                            } else {
                                showStatus('❌ Recovery plan failed: ' + (message.error || 'Unknown error'), 'error');
                            }
                            break;
                        case 'recoveryStepProgress':
                            updateProgress(message.percentage, message.text);
                            break;
                    }
                });
            </script>
        </body>
        </html>`;
    }
}
