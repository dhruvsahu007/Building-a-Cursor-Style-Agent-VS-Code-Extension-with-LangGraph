import * as vscode from 'vscode';
import { TerminalManager, TerminalResult } from '../core/terminalManager';
import { CodeEvaluationEngine, TestSuiteResult, CodeAnalysisResult } from '../core/codeEvaluationEngine';
import { EventEmitter } from 'events';

export interface ErrorRecoveryStep {
    id: string;
    description: string;
    command?: string;
    action: () => Promise<void>;
    severity: 'low' | 'medium' | 'high';
    category: 'syntax' | 'dependency' | 'configuration' | 'runtime' | 'test';
}

export interface ErrorContext {
    error: Error | string;
    command?: string;
    file?: string;
    line?: number;
    stack?: string;
    timestamp: Date;
}

export interface RecoveryPlan {
    id: string;
    title: string;
    description: string;
    steps: ErrorRecoveryStep[];
    estimatedTime: number;
    successRate: number;
}

export class ErrorRecoveryManager extends EventEmitter {
    private recoveryHistory: Map<string, ErrorContext[]> = new Map();
    private availableRecoveryPlans: Map<string, RecoveryPlan> = new Map();
    private activeRecoverySession?: {
        plan: RecoveryPlan;
        currentStep: number;
        startTime: Date;
    };

    constructor(
        private terminalManager: TerminalManager,
        private codeEvaluationEngine: CodeEvaluationEngine,
        private context: vscode.ExtensionContext
    ) {
        super();
        this.initializeRecoveryPlans();
        this.setupErrorListeners();
    }

    /**
     * Analyze an error and suggest recovery steps
     */
    async analyzeError(errorContext: ErrorContext): Promise<RecoveryPlan[]> {
        console.log('[ErrorRecoveryManager] Analyzing error:', errorContext);
        
        // Store error in history
        const errorKey = this.getErrorKey(errorContext);
        if (!this.recoveryHistory.has(errorKey)) {
            this.recoveryHistory.set(errorKey, []);
        }
        this.recoveryHistory.get(errorKey)!.push(errorContext);

        // Analyze error type and suggest recovery plans
        const suggestedPlans = await this.suggestRecoveryPlans(errorContext);
        
        this.emit('errorAnalyzed', { errorContext, suggestedPlans });
        
        return suggestedPlans;
    }

    /**
     * Execute a recovery plan
     */
    async executeRecoveryPlan(planId: string): Promise<boolean> {
        const plan = this.availableRecoveryPlans.get(planId);
        if (!plan) {
            throw new Error(`Recovery plan ${planId} not found`);
        }

        console.log(`[ErrorRecoveryManager] Executing recovery plan: ${plan.title}`);
        
        this.activeRecoverySession = {
            plan,
            currentStep: 0,
            startTime: new Date()
        };

        try {
            for (let i = 0; i < plan.steps.length; i++) {
                this.activeRecoverySession.currentStep = i;
                const step = plan.steps[i];
                
                console.log(`[ErrorRecoveryManager] Executing step ${i + 1}/${plan.steps.length}: ${step.description}`);
                
                // Show progress to user
                await vscode.window.withProgress({
                    location: vscode.ProgressLocation.Notification,
                    title: `Recovery Step ${i + 1}/${plan.steps.length}`,
                    cancellable: false
                }, async (progress) => {
                    progress.report({ message: step.description });
                    await step.action();
                });

                // Emit step completion
                this.emit('recoveryStepCompleted', { step, stepIndex: i, plan });
            }

            this.activeRecoverySession = undefined;
            
            console.log('[ErrorRecoveryManager] Recovery plan completed successfully');
            this.emit('recoveryPlanCompleted', { plan, success: true });
            
            return true;
        } catch (error) {
            this.activeRecoverySession = undefined;
            
            console.error('[ErrorRecoveryManager] Recovery plan failed:', error);
            this.emit('recoveryPlanCompleted', { plan, success: false, error });
            
            return false;
        }
    }

    /**
     * Get current recovery session status
     */
    getActiveRecoverySession(): typeof this.activeRecoverySession {
        return this.activeRecoverySession;
    }

    /**
     * Cancel active recovery session
     */
    cancelRecovery(): void {
        if (this.activeRecoverySession) {
            const plan = this.activeRecoverySession.plan;
            this.activeRecoverySession = undefined;
            
            console.log('[ErrorRecoveryManager] Recovery session cancelled');
            this.emit('recoveryPlanCancelled', { plan });
        }
    }

    /**
     * Get error history for a specific error type
     */
    getErrorHistory(errorKey?: string): ErrorContext[] {
        if (errorKey) {
            return this.recoveryHistory.get(errorKey) || [];
        }
        
        // Return all errors
        const allErrors: ErrorContext[] = [];
        for (const errors of this.recoveryHistory.values()) {
            allErrors.push(...errors);
        }
        
        return allErrors.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    }

    /**
     * Clear error history
     */
    clearErrorHistory(): void {
        this.recoveryHistory.clear();
        this.emit('errorHistoryCleared');
    }

    private async suggestRecoveryPlans(errorContext: ErrorContext): Promise<RecoveryPlan[]> {
        const suggestions: RecoveryPlan[] = [];
        const errorMessage = typeof errorContext.error === 'string' ? errorContext.error : errorContext.error.message;
        const errorLower = errorMessage.toLowerCase();

        // Analyze error patterns and suggest appropriate recovery plans
        if (errorLower.includes('module not found') || errorLower.includes('cannot find module')) {
            suggestions.push(this.availableRecoveryPlans.get('install-dependencies')!);
        }

        if (errorLower.includes('syntax error') || errorLower.includes('unexpected token')) {
            suggestions.push(this.availableRecoveryPlans.get('fix-syntax-errors')!);
        }

        if (errorLower.includes('test') && errorLower.includes('fail')) {
            suggestions.push(this.availableRecoveryPlans.get('fix-failing-tests')!);
        }

        if (errorLower.includes('permission denied') || errorLower.includes('access denied')) {
            suggestions.push(this.availableRecoveryPlans.get('fix-permissions')!);
        }

        if (errorLower.includes('port') && errorLower.includes('already in use')) {
            suggestions.push(this.availableRecoveryPlans.get('fix-port-conflict')!);
        }

        if (errorLower.includes('command not found') || errorLower.includes('is not recognized')) {
            suggestions.push(this.availableRecoveryPlans.get('install-tools')!);
        }

        // If no specific recovery plans match, suggest generic diagnostic plan
        if (suggestions.length === 0) {
            suggestions.push(this.availableRecoveryPlans.get('generic-diagnostic')!);
        }

        return suggestions;
    }

    private initializeRecoveryPlans(): void {
        // Install Dependencies Recovery Plan
        this.availableRecoveryPlans.set('install-dependencies', {
            id: 'install-dependencies',
            title: 'Install Missing Dependencies',
            description: 'Install missing packages and dependencies',
            estimatedTime: 60000, // 1 minute
            successRate: 0.9,
            steps: [
                {
                    id: 'check-package-manager',
                    description: 'Detecting package manager',
                    severity: 'low',
                    category: 'dependency',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) return;
                        
                        // Check for package.json, requirements.txt, etc.
                        try {
                            await vscode.workspace.fs.stat(vscode.Uri.joinPath(workspaceFolder.uri, 'package.json'));
                            console.log('[Recovery] Detected Node.js project');
                        } catch {
                            console.log('[Recovery] No package.json found');
                        }
                    }
                },
                {
                    id: 'install-npm-deps',
                    description: 'Installing npm dependencies',
                    command: 'npm install',
                    severity: 'medium',
                    category: 'dependency',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) return;
                        
                        try {
                            await this.terminalManager.runCommand('npm install', {
                                workingDirectory: workspaceFolder.uri.fsPath
                            });
                        } catch (error) {
                            // Try yarn as fallback
                            await this.terminalManager.runCommand('yarn install', {
                                workingDirectory: workspaceFolder.uri.fsPath
                            });
                        }
                    }
                },
                {
                    id: 'verify-installation',
                    description: 'Verifying installation',
                    severity: 'low',
                    category: 'dependency',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) return;
                        
                        await this.terminalManager.runCommand('npm list --depth=0', {
                            workingDirectory: workspaceFolder.uri.fsPath
                        });
                    }
                }
            ]
        });

        // Fix Syntax Errors Recovery Plan
        this.availableRecoveryPlans.set('fix-syntax-errors', {
            id: 'fix-syntax-errors',
            title: 'Fix Syntax Errors',
            description: 'Analyze and fix syntax errors in code',
            estimatedTime: 30000, // 30 seconds
            successRate: 0.7,
            steps: [
                {
                    id: 'analyze-syntax',
                    description: 'Analyzing syntax errors',
                    severity: 'medium',
                    category: 'syntax',
                    action: async () => {
                        if (vscode.window.activeTextEditor) {
                            const file = vscode.window.activeTextEditor.document.fileName;
                            const errors = await this.codeEvaluationEngine.detectSyntaxErrors(file);
                            
                            if (errors.length > 0) {
                                const message = `Found ${errors.length} syntax error(s). First error: ${errors[0].message} at line ${errors[0].line}`;
                                vscode.window.showWarningMessage(message);
                            }
                        }
                    }
                },
                {
                    id: 'suggest-fixes',
                    description: 'Suggesting syntax fixes',
                    severity: 'low',
                    category: 'syntax',
                    action: async () => {
                        vscode.window.showInformationMessage(
                            'Review the Problems panel for syntax errors and suggested fixes.',
                            'Open Problems Panel'
                        ).then(selection => {
                            if (selection === 'Open Problems Panel') {
                                vscode.commands.executeCommand('workbench.panel.markers.view.focus');
                            }
                        });
                    }
                }
            ]
        });

        // Fix Failing Tests Recovery Plan
        this.availableRecoveryPlans.set('fix-failing-tests', {
            id: 'fix-failing-tests',
            title: 'Fix Failing Tests',
            description: 'Analyze and fix failing tests',
            estimatedTime: 120000, // 2 minutes
            successRate: 0.6,
            steps: [
                {
                    id: 'run-tests',
                    description: 'Running test suite',
                    command: 'npm test',
                    severity: 'medium',
                    category: 'test',
                    action: async () => {
                        try {
                            const results = await this.codeEvaluationEngine.executeTests();
                            
                            if (results.failedTests > 0) {
                                const message = `Found ${results.failedTests} failing test(s) out of ${results.totalTests} total tests.`;
                                vscode.window.showWarningMessage(message);
                            } else {
                                vscode.window.showInformationMessage('All tests are now passing!');
                            }
                        } catch (error) {
                            console.error('[Recovery] Test execution failed:', error);
                        }
                    }
                },
                {
                    id: 'analyze-failures',
                    description: 'Analyzing test failures',
                    severity: 'high',
                    category: 'test',
                    action: async () => {
                        const testResults = this.codeEvaluationEngine.getTestResults();
                        if (testResults) {
                            const failedTests = testResults.tests.filter(t => t.status === 'failed');
                            if (failedTests.length > 0) {
                                const message = `Failed tests: ${failedTests.map(t => t.testName).join(', ')}`;
                                vscode.window.showErrorMessage(message);
                            }
                        }
                    }
                }
            ]
        });

        // Fix Permissions Recovery Plan
        this.availableRecoveryPlans.set('fix-permissions', {
            id: 'fix-permissions',
            title: 'Fix Permission Issues',
            description: 'Resolve file and directory permission issues',
            estimatedTime: 45000, // 45 seconds
            successRate: 0.8,
            steps: [
                {
                    id: 'check-permissions',
                    description: 'Checking file permissions',
                    severity: 'medium',
                    category: 'configuration',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) return;
                        
                        const isWindows = process.platform === 'win32';
                        if (!isWindows) {
                            await this.terminalManager.runCommand('ls -la', {
                                workingDirectory: workspaceFolder.uri.fsPath
                            });
                        }
                    }
                },
                {
                    id: 'fix-node-modules',
                    description: 'Fixing node_modules permissions',
                    severity: 'high',
                    category: 'configuration',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) return;
                        
                        const isWindows = process.platform === 'win32';
                        if (!isWindows) {
                            try {
                                await this.terminalManager.runCommand('chmod -R 755 node_modules', {
                                    workingDirectory: workspaceFolder.uri.fsPath
                                });
                            } catch (error) {
                                console.warn('[Recovery] Could not fix node_modules permissions');
                            }
                        }
                    }
                }
            ]
        });

        // Fix Port Conflict Recovery Plan
        this.availableRecoveryPlans.set('fix-port-conflict', {
            id: 'fix-port-conflict',
            title: 'Fix Port Conflicts',
            description: 'Resolve port conflicts for development servers',
            estimatedTime: 30000, // 30 seconds
            successRate: 0.95,
            steps: [
                {
                    id: 'find-port-usage',
                    description: 'Finding processes using ports',
                    severity: 'medium',
                    category: 'runtime',
                    action: async () => {
                        const isWindows = process.platform === 'win32';
                        const command = isWindows ? 'netstat -ano | findstr :3000' : 'lsof -i :3000';
                        
                        try {
                            const result = await this.terminalManager.runCommand(command);
                            if (result.output.trim()) {
                                vscode.window.showWarningMessage('Port 3000 is in use. Consider using a different port.');
                            }
                        } catch (error) {
                            console.warn('[Recovery] Could not check port usage');
                        }
                    }
                },
                {
                    id: 'suggest-alternative-port',
                    description: 'Suggesting alternative port',
                    severity: 'low',
                    category: 'configuration',
                    action: async () => {
                        const result = await vscode.window.showInformationMessage(
                            'Would you like to use a different port for your development server?',
                            'Use Port 3001',
                            'Use Port 8080',
                            'Cancel'
                        );
                        
                        if (result && result !== 'Cancel') {
                            const port = result.includes('3001') ? '3001' : '8080';
                            vscode.window.showInformationMessage(`Consider using port ${port} in your configuration.`);
                        }
                    }
                }
            ]
        });

        // Install Tools Recovery Plan
        this.availableRecoveryPlans.set('install-tools', {
            id: 'install-tools',
            title: 'Install Missing Tools',
            description: 'Install missing development tools and CLI utilities',
            estimatedTime: 180000, // 3 minutes
            successRate: 0.85,
            steps: [
                {
                    id: 'detect-missing-tools',
                    description: 'Detecting missing tools',
                    severity: 'medium',
                    category: 'configuration',
                    action: async () => {
                        const tools = ['node', 'npm', 'git'];
                        const missingTools: string[] = [];
                        
                        for (const tool of tools) {
                            try {
                                await this.terminalManager.runCommand(`${tool} --version`);
                            } catch (error) {
                                missingTools.push(tool);
                            }
                        }
                        
                        if (missingTools.length > 0) {
                            vscode.window.showWarningMessage(`Missing tools: ${missingTools.join(', ')}`);
                        }
                    }
                },
                {
                    id: 'install-node',
                    description: 'Installing Node.js (if missing)',
                    severity: 'high',
                    category: 'configuration',
                    action: async () => {
                        try {
                            await this.terminalManager.runCommand('node --version');
                        } catch (error) {
                            vscode.window.showErrorMessage(
                                'Node.js is not installed. Please install Node.js from https://nodejs.org/',
                                'Open Node.js Website'
                            ).then(selection => {
                                if (selection === 'Open Node.js Website') {
                                    vscode.env.openExternal(vscode.Uri.parse('https://nodejs.org/'));
                                }
                            });
                        }
                    }
                }
            ]
        });

        // Generic Diagnostic Recovery Plan
        this.availableRecoveryPlans.set('generic-diagnostic', {
            id: 'generic-diagnostic',
            title: 'Generic Error Diagnostic',
            description: 'Run general diagnostics to identify the issue',
            estimatedTime: 90000, // 1.5 minutes
            successRate: 0.5,
            steps: [
                {
                    id: 'check-workspace',
                    description: 'Checking workspace configuration',
                    severity: 'low',
                    category: 'configuration',
                    action: async () => {
                        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                        if (!workspaceFolder) {
                            vscode.window.showErrorMessage('No workspace folder found');
                            return;
                        }
                        
                        console.log(`[Recovery] Workspace: ${workspaceFolder.uri.fsPath}`);
                    }
                },
                {
                    id: 'run-code-analysis',
                    description: 'Running code analysis',
                    severity: 'medium',
                    category: 'syntax',
                    action: async () => {
                        try {
                            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                            if (workspaceFolder) {
                                await this.codeEvaluationEngine.analyzeCode();
                                vscode.window.showInformationMessage('Code analysis completed. Check the output panel for details.');
                            }
                        } catch (error) {
                            console.error('[Recovery] Code analysis failed:', error);
                        }
                    }
                },
                {
                    id: 'check-logs',
                    description: 'Checking application logs',
                    severity: 'low',
                    category: 'runtime',
                    action: async () => {
                        vscode.window.showInformationMessage(
                            'Check the Output and Terminal panels for error details.',
                            'Open Output Panel'
                        ).then(selection => {
                            if (selection === 'Open Output Panel') {
                                vscode.commands.executeCommand('workbench.action.output.toggleOutput');
                            }
                        });
                    }
                }
            ]
        });
    }

    private setupErrorListeners(): void {
        // Listen for terminal command failures
        this.terminalManager.on('commandFailed', (result: TerminalResult) => {
            const errorContext: ErrorContext = {
                error: result.error || 'Command failed',
                command: result.command,
                timestamp: result.timestamp
            };
            
            this.analyzeError(errorContext);
        });

        // Listen for test failures
        this.codeEvaluationEngine.on('testsFailed', (error: any) => {
            const errorContext: ErrorContext = {
                error: error,
                timestamp: new Date()
            };
            
            this.analyzeError(errorContext);
        });
    }

    private getErrorKey(errorContext: ErrorContext): string {
        const errorMessage = typeof errorContext.error === 'string' ? errorContext.error : errorContext.error.message;
        return `${errorMessage.slice(0, 100)}_${errorContext.command || 'unknown'}`;
    }
}
