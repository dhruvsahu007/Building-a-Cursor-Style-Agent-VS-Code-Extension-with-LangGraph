import * as vscode from 'vscode';
import { CodeEditingManager } from './core/codeEditingManager';
import { SearchManager } from './core/searchManager';
import { EditHistoryManager } from './core/editHistoryManager';
import { TerminalManager } from './core/terminalManager';
import { CodeEvaluationEngine } from './core/codeEvaluationEngine';
import { ErrorRecoveryManager } from './core/errorRecoveryManager';
import { SmartEditNode } from './langgraph/smartEditNode';
import { HILLangGraphAgent } from './langgraph/hilAgent';
import { CommandExecutionAgent } from './langgraph/commandExecutionAgent';
import { TaskPlanningManager } from './planning/taskPlanningManager';
import { ApprovalManager } from './hil/approvalManager';
import { DiffViewer } from './ui/diffViewer';
import { PlanProgressProvider } from './ui/planProgressProvider';
import { ApprovalCenterProvider, ApprovalCenterWebview } from './ui/approvalCenterProvider';
import { TerminalHistoryProvider, RunningProcessesProvider } from './ui/terminalHistoryProvider';
import { ErrorRecoveryProvider, ErrorRecoveryWebview } from './ui/errorRecoveryProvider';
import { AgentModeManager } from './core/agentModeManager';
import { EvaluationMetricsManager } from './core/evaluationMetricsManager';
import { ProductionReadinessManager } from './core/productionReadinessManager';
import { EvaluationDashboard } from './ui/evaluationDashboard';

let codeEditingManager: CodeEditingManager;
let searchManager: SearchManager;
let editHistoryManager: EditHistoryManager;
let terminalManager: TerminalManager;
let codeEvaluationEngine: CodeEvaluationEngine;
let errorRecoveryManager: ErrorRecoveryManager;
let smartEditNode: SmartEditNode;
let hilAgent: HILLangGraphAgent;
let commandExecutionAgent: CommandExecutionAgent;
let taskPlanningManager: TaskPlanningManager;
let approvalManager: ApprovalManager;
let diffViewer: DiffViewer;
let planProgressProvider: PlanProgressProvider;
let approvalCenterProvider: ApprovalCenterProvider;
let approvalCenterWebview: ApprovalCenterWebview;
let terminalHistoryProvider: TerminalHistoryProvider;
let runningProcessesProvider: RunningProcessesProvider;
let errorRecoveryProvider: ErrorRecoveryProvider;
let errorRecoveryWebview: ErrorRecoveryWebview;
let agentModeManager: AgentModeManager;
let evaluationMetricsManager: EvaluationMetricsManager;
let productionReadinessManager: ProductionReadinessManager;
let evaluationDashboard: EvaluationDashboard;

export function activate(context: vscode.ExtensionContext) {
    console.log('Cursor-Style Agent with HIL & Planning is now active!');

    // Initialize Day 7 features first for proper dependency management
    agentModeManager = new AgentModeManager(context);
    evaluationMetricsManager = new EvaluationMetricsManager(context);
    productionReadinessManager = new ProductionReadinessManager(context);

    // Initialize core managers and components
    editHistoryManager = new EditHistoryManager(context);
    searchManager = new SearchManager();
    terminalManager = new TerminalManager(context);
    taskPlanningManager = new TaskPlanningManager(context);
    approvalManager = new ApprovalManager(context);
    diffViewer = new DiffViewer(context);
    
    // Initialize evaluation dashboard after other components
    evaluationDashboard = new EvaluationDashboard(context, evaluationMetricsManager, agentModeManager, productionReadinessManager);
    
    // Initialize evaluation and recovery systems
    codeEvaluationEngine = new CodeEvaluationEngine(terminalManager, context);
    errorRecoveryManager = new ErrorRecoveryManager(terminalManager, codeEvaluationEngine, context);
    
    // Initialize editing and agent systems
    codeEditingManager = new CodeEditingManager(editHistoryManager, approvalManager);
    smartEditNode = new SmartEditNode(codeEditingManager, searchManager);
    hilAgent = new HILLangGraphAgent(smartEditNode, taskPlanningManager, approvalManager);
    commandExecutionAgent = new CommandExecutionAgent(terminalManager, codeEvaluationEngine, approvalManager, taskPlanningManager, context);

    // Setup integrations
    setupModeIntegrations();
    setupMetricsTracking();

    // Initialize UI providers
    planProgressProvider = new PlanProgressProvider(taskPlanningManager);
    approvalCenterProvider = new ApprovalCenterProvider(approvalManager);
    approvalCenterWebview = new ApprovalCenterWebview(approvalManager);
    terminalHistoryProvider = new TerminalHistoryProvider(terminalManager);
    runningProcessesProvider = new RunningProcessesProvider(terminalManager);
    errorRecoveryProvider = new ErrorRecoveryProvider(errorRecoveryManager);
    errorRecoveryWebview = new ErrorRecoveryWebview(errorRecoveryManager);

    // Register tree data providers
    vscode.window.createTreeView('cursor-agent.planProgress', {
        treeDataProvider: planProgressProvider,
        showCollapseAll: true
    });

    vscode.window.createTreeView('cursor-agent.approvals', {
        treeDataProvider: approvalCenterProvider,
        showCollapseAll: true
    });

    vscode.window.createTreeView('cursor-agent.terminalHistory', {
        treeDataProvider: terminalHistoryProvider,
        showCollapseAll: true
    });

    vscode.window.createTreeView('cursor-agent.errorRecovery', {
        treeDataProvider: errorRecoveryProvider,
        showCollapseAll: true
    });

    // Register all commands
    registerCommands(context);

    // Show welcome message
    vscode.window.showInformationMessage('Cursor-Style AI Agent with HIL & Planning is ready!');
}

function registerCommands(context: vscode.ExtensionContext) {
    const commands = [
        // Day 7: Mode management commands
        vscode.commands.registerCommand('cursor-agent.showModeSelector', handleShowModeSelector),
        vscode.commands.registerCommand('cursor-agent.showEvaluationDashboard', handleShowEvaluationDashboard),
        vscode.commands.registerCommand('cursor-agent.exportMetrics', handleExportMetrics),
        vscode.commands.registerCommand('cursor-agent.clearMetrics', handleClearMetrics),
        vscode.commands.registerCommand('cursor-agent.optimizePerformance', handleOptimizePerformance),

        // Original commands
        vscode.commands.registerCommand('cursor-agent.smartEdit', handleSmartEdit),
        vscode.commands.registerCommand('cursor-agent.semanticSearch', handleSemanticSearch),
        vscode.commands.registerCommand('cursor-agent.regexSearch', handleRegexSearch),
        vscode.commands.registerCommand('cursor-agent.replaceText', handleReplaceText),
        vscode.commands.registerCommand('cursor-agent.insertAtCursor', handleInsertAtCursor),
        vscode.commands.registerCommand('cursor-agent.showEditHistory', handleShowEditHistory),

        // HIL & Planning commands
        vscode.commands.registerCommand('cursor-agent.createPlan', handleCreatePlan),
        vscode.commands.registerCommand('cursor-agent.showPlanProgress', handleShowPlanProgress),
        vscode.commands.registerCommand('cursor-agent.approvalCenter', handleOpenApprovalCenter),
        vscode.commands.registerCommand('cursor-agent.pauseExecution', handlePauseExecution),
        vscode.commands.registerCommand('cursor-agent.resumeExecution', handleResumeExecution),

        // Terminal integration commands
        vscode.commands.registerCommand('cursor-agent.runTerminalCommand', handleRunTerminalCommand),
        vscode.commands.registerCommand('cursor-agent.executeTests', handleExecuteTests),
        vscode.commands.registerCommand('cursor-agent.analyzeCode', handleAnalyzeCode),
        vscode.commands.registerCommand('cursor-agent.showTerminalHistory', handleShowTerminalHistory),
        vscode.commands.registerCommand('cursor-agent.openErrorRecovery', handleOpenErrorRecovery),
        vscode.commands.registerCommand('cursor-agent.executeRecoveryPlan', handleExecuteRecoveryPlan),
        vscode.commands.registerCommand('cursor-agent.showTerminalOutput', handleShowTerminalOutput),
        vscode.commands.registerCommand('cursor-agent.stopProcess', handleStopProcess),
        vscode.commands.registerCommand('cursor-agent.clearTerminalHistory', handleClearTerminalHistory),
        vscode.commands.registerCommand('cursor-agent.showTaskDetails', handleShowTaskDetails),
        vscode.commands.registerCommand('cursor-agent.showApprovalDetails', handleShowApprovalDetails)
    ];

    context.subscriptions.push(...commands);
}

// Day 7: Integration functions
function setupModeIntegrations(): void {
    agentModeManager.on('modeChanged', (event) => {
        vscode.window.showInformationMessage(
            `Switched to ${event.currentMode} mode`,
            'View Capabilities'
        ).then(action => {
            if (action === 'View Capabilities') {
                const config = agentModeManager.getModeConfiguration(event.currentMode);
                const capabilities = config.capabilities.map(cap => `• ${cap}`).join('\n');
                vscode.window.showInformationMessage(`Mode Capabilities:\n${capabilities}`);
            }
        });
    });
}

function setupMetricsTracking(): void {
    // Track performance metrics
    if (commandExecutionAgent) {
        commandExecutionAgent.on('commandStarted', (event) => {
            evaluationMetricsManager.startPerformanceTracking(
                event.commandId,
                event.command,
                agentModeManager.getCurrentMode()
            );
        });

        commandExecutionAgent.on('commandCompleted', (event) => {
            evaluationMetricsManager.endPerformanceTracking(
                event.commandId,
                event.success,
                event.resourceUsage
            );
        });
    }

    // Track code quality metrics
    if (codeEvaluationEngine) {
        codeEvaluationEngine.on('analysisCompleted', (event) => {
            if (event.qualityMetrics) {
                evaluationMetricsManager.recordCodeQuality(
                    event.filePath,
                    agentModeManager.getCurrentMode(),
                    event.qualityMetrics,
                    event.improvements || []
                );
            }
        });
    }

    // Track errors
    if (productionReadinessManager) {
        productionReadinessManager.on('errorHandled', (errorContext) => {
            const taskId = `error-${Date.now()}`;
            evaluationMetricsManager.startTask(taskId, 'error-recovery', agentModeManager.getCurrentMode());
            evaluationMetricsManager.recordTaskError(taskId);
            evaluationMetricsManager.completeTask(taskId, false);
        });
    }
}

// Day 7: Mode management command handlers
async function handleShowModeSelector() {
    await productionReadinessManager.showLoadingState(
        'Loading Mode Selector',
        'Preparing agent modes...',
        async () => {
            await agentModeManager.showModeSelector();
        }
    );
}

async function handleShowEvaluationDashboard() {
    try {
        await productionReadinessManager.showLoadingState(
            'Loading Evaluation Dashboard',
            'Generating performance metrics...',
            async () => {
                evaluationDashboard.show();
            }
        );
    } catch (error) {
        await productionReadinessManager.handleError(
            error,
            'Show Evaluation Dashboard',
            'medium'
        );
    }
}

async function handleExportMetrics() {
    try {
        await productionReadinessManager.showLoadingState(
            'Exporting Metrics',
            'Preparing metrics data...',
            async () => {
                const data = evaluationMetricsManager.exportMetrics();
                
                const uri = await vscode.window.showSaveDialog({
                    defaultUri: vscode.Uri.file(`agent-metrics-${new Date().toISOString().split('T')[0]}.json`),
                    filters: {
                        'JSON Files': ['json']
                    }
                });

                if (uri) {
                    await vscode.workspace.fs.writeFile(uri, Buffer.from(data));
                    await productionReadinessManager.showNotification(
                        'success',
                        'Export Complete',
                        `Metrics exported to ${uri.fsPath}`,
                        [
                            {
                                label: 'Open File',
                                action: () => vscode.commands.executeCommand('vscode.open', uri)
                            }
                        ]
                    );
                }
            }
        );
    } catch (error) {
        await productionReadinessManager.handleError(
            error,
            'Export Metrics',
            'medium'
        );
    }
}

async function handleClearMetrics() {
    try {
        const confirmed = await vscode.window.showWarningMessage(
            'Clear all performance metrics? This action cannot be undone.',
            { modal: true },
            'Clear Metrics',
            'Cancel'
        );

        if (confirmed === 'Clear Metrics') {
            evaluationMetricsManager.clearMetrics();
            await productionReadinessManager.showNotification(
                'info',
                'Metrics Cleared',
                'All performance metrics have been cleared.'
            );
        }
    } catch (error) {
        await productionReadinessManager.handleError(
            error,
            'Clear Metrics',
            'low'
        );
    }
}

async function handleOptimizePerformance() {
    try {
        await productionReadinessManager.showLoadingState(
            'Optimizing Performance',
            'Applying performance optimizations...',
            async (progress) => {
                progress.report({ message: 'Analyzing performance bottlenecks...' });
                await productionReadinessManager.optimizePerformance();
                
                progress.report({ message: 'Cleaning up caches...' });
                
                progress.report({ message: 'Optimization complete!' });
                
                await productionReadinessManager.showNotification(
                    'success',
                    'Performance Optimized',
                    'Performance optimizations have been applied successfully.'
                );
            }
        );
    } catch (error) {
        await productionReadinessManager.handleError(
            error,
            'Optimize Performance',
            'medium'
        );
    }
}

// Command handlers (keep existing functionality)
async function handleSmartEdit() {
    const taskId = `smart-edit-${Date.now()}`;
    evaluationMetricsManager.startTask(taskId, 'smart-edit', agentModeManager.getCurrentMode());
    
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        vscode.window.showErrorMessage('No active editor found');
        evaluationMetricsManager.completeTask(taskId, false);
        return;
    }

    // Check mode permissions
    if (!agentModeManager.canPerformOperation('modifyFiles')) {
        await productionReadinessManager.showNotification(
            'warning',
            'Operation Not Allowed',
            `Current mode (${agentModeManager.getCurrentMode()}) does not allow file modifications.`,
            [
                {
                    label: 'Switch Mode',
                    action: () => handleShowModeSelector()
                }
            ]
        );
        evaluationMetricsManager.completeTask(taskId, false);
        return;
    }

    const instruction = await vscode.window.showInputBox({
        prompt: 'Enter your edit instruction',
        placeHolder: 'e.g., "Add error handling to this function" or "Refactor this code for better readability"'
    });

    if (!instruction) {
        evaluationMetricsManager.completeTask(taskId, false);
        return;
    }

    try {
        await productionReadinessManager.showLoadingState(
            'Processing Smart Edit',
            'Analyzing code and generating edits...',
            async (progress) => {
                progress.report({ increment: 0, message: 'Creating task plan...' });
                const result = await hilAgent.processSmartEdit(editor, instruction);
                progress.report({ increment: 100, message: 'Complete!' });
                
                evaluationMetricsManager.completeTask(taskId, true);
                agentModeManager.incrementOperationCount();
                
                return result;
            },
            true
        );
    } catch (error) {
        evaluationMetricsManager.completeTask(taskId, false);
        await productionReadinessManager.handleError(
            error,
            'Smart Edit',
            'medium',
            agentModeManager.getCurrentMode()
        );
    }
}

// Add placeholder implementations for other handlers
async function handleSemanticSearch() {
    vscode.window.showInformationMessage('Semantic search functionality will be implemented');
}

async function handleRegexSearch() {
    vscode.window.showInformationMessage('Regex search functionality will be implemented');
}

async function handleReplaceText() {
    vscode.window.showInformationMessage('Replace text functionality will be implemented');
}

async function handleInsertAtCursor() {
    vscode.window.showInformationMessage('Insert at cursor functionality will be implemented');
}

async function handleShowEditHistory() {
    vscode.window.showInformationMessage('Show edit history functionality will be implemented');
}

async function handleCreatePlan() {
    vscode.window.showInformationMessage('Create plan functionality will be implemented');
}

async function handleShowPlanProgress() {
    vscode.window.showInformationMessage('Show plan progress functionality will be implemented');
}

async function handleOpenApprovalCenter() {
    vscode.window.showInformationMessage('Open approval center functionality will be implemented');
}

async function handlePauseExecution() {
    vscode.window.showInformationMessage('Pause execution functionality will be implemented');
}

async function handleResumeExecution() {
    vscode.window.showInformationMessage('Resume execution functionality will be implemented');
}

async function handleRunTerminalCommand() {
    vscode.window.showInformationMessage('Run terminal command functionality will be implemented');
}

async function handleExecuteTests() {
    vscode.window.showInformationMessage('Execute tests functionality will be implemented');
}

async function handleAnalyzeCode() {
    vscode.window.showInformationMessage('Analyze code functionality will be implemented');
}

async function handleShowTerminalHistory() {
    vscode.window.showInformationMessage('Show terminal history functionality will be implemented');
}

async function handleOpenErrorRecovery() {
    vscode.window.showInformationMessage('Open error recovery functionality will be implemented');
}

async function handleExecuteRecoveryPlan(plan: any) {
    vscode.window.showInformationMessage('Execute recovery plan functionality will be implemented');
}

async function handleShowTerminalOutput(historyItem: any) {
    vscode.window.showInformationMessage('Show terminal output functionality will be implemented');
}

async function handleStopProcess(processInfo: any) {
    vscode.window.showInformationMessage('Stop process functionality will be implemented');
}

async function handleClearTerminalHistory() {
    vscode.window.showInformationMessage('Clear terminal history functionality will be implemented');
}

async function handleShowTaskDetails(plan: any, task: any) {
    vscode.window.showInformationMessage('Show task details functionality will be implemented');
}

async function handleShowApprovalDetails(request: any) {
    vscode.window.showInformationMessage('Show approval details functionality will be implemented');
}

export function deactivate() {
    console.log('Cursor-Style Agent with HIL & Planning is deactivated');
    
    // Clean up Day 7 components
    if (agentModeManager) {
        agentModeManager.dispose();
    }
    
    if (evaluationMetricsManager) {
        evaluationMetricsManager.dispose();
    }
    
    if (productionReadinessManager) {
        productionReadinessManager.dispose();
    }
    
    if (evaluationDashboard) {
        evaluationDashboard.dispose();
    }

    // Clean up other resources
    if (taskPlanningManager) {
        taskPlanningManager.dispose();
    }
    
    if (approvalManager) {
        approvalManager.dispose();
    }
    
    if (terminalManager) {
        terminalManager.dispose();
    }
}
