import * as vscode from 'vscode';
import { TerminalManager, TerminalResult } from '../core/terminalManager';
import { CodeEvaluationEngine, TestSuiteResult, CodeAnalysisResult } from '../core/codeEvaluationEngine';
import { ApprovalManager } from '../hil/approvalManager';
import { TaskPlanningManager, Task } from '../planning/taskPlanningManager';
import { EventEmitter } from 'events';

export interface CommandExecutionNode {
    id: string;
    type: 'command' | 'test' | 'analysis' | 'approval' | 'conditional';
    command?: string;
    condition?: (result: any) => boolean;
    successPath?: string;
    failurePath?: string;
    metadata: {
        description: string;
        timeout?: number;
        requiresApproval?: boolean;
        retryCount?: number;
    };
}

export interface WorkflowResult {
    nodeId: string;
    success: boolean;
    result?: any;
    error?: string;
    timestamp: Date;
    duration: number;
}

export interface SmartWorkflowState {
    currentNode: string;
    nodeResults: Map<string, WorkflowResult>;
    context: { [key: string]: any };
    startTime: Date;
    isCompleted: boolean;
    error?: Error;
}

export class CommandExecutionAgent extends EventEmitter {
    private workflows: Map<string, CommandExecutionNode[]> = new Map();
    private activeWorkflows: Map<string, SmartWorkflowState> = new Map();

    constructor(
        private terminalManager: TerminalManager,
        private codeEvaluationEngine: CodeEvaluationEngine,
        private approvalManager: ApprovalManager,
        private taskPlanningManager: TaskPlanningManager,
        private context: vscode.ExtensionContext
    ) {
        super();
        this.initializeDefaultWorkflows();
    }

    /**
     * Execute a smart workflow with conditional logic
     */
    async executeWorkflow(workflowId: string, context?: { [key: string]: any }): Promise<SmartWorkflowState> {
        const workflow = this.workflows.get(workflowId);
        if (!workflow) {
            throw new Error(`Workflow ${workflowId} not found`);
        }

        const executionId = this.generateExecutionId();
        const state: SmartWorkflowState = {
            currentNode: workflow[0].id,
            nodeResults: new Map(),
            context: context || {},
            startTime: new Date(),
            isCompleted: false
        };

        this.activeWorkflows.set(executionId, state);

        console.log(`[CommandExecutionAgent] Starting workflow: ${workflowId}`);
        this.emit('workflowStarted', { workflowId, executionId, state });

        try {
            await this.executeWorkflowNodes(executionId, workflow);
            state.isCompleted = true;
            
            console.log(`[CommandExecutionAgent] Workflow completed: ${workflowId}`);
            this.emit('workflowCompleted', { workflowId, executionId, state });
        } catch (error) {
            state.error = error instanceof Error ? error : new Error(String(error));
            state.isCompleted = true;
            
            console.error(`[CommandExecutionAgent] Workflow failed: ${workflowId}`, error);
            this.emit('workflowFailed', { workflowId, executionId, state, error });
            
            // Trigger error recovery
            await this.handleWorkflowError(executionId, error);
        }

        return state;
    }

    /**
     * Execute terminal command with intelligent interpretation
     */
    async executeCommandWithAnalysis(command: string, options?: {
        workingDirectory?: string;
        requiresApproval?: boolean;
        expectedOutcome?: 'success' | 'failure' | 'any';
        retryOnFailure?: boolean;
        maxRetries?: number;
    }): Promise<{
        result: TerminalResult;
        interpretation: CommandInterpretation;
        suggestedActions: string[];
    }> {
        console.log(`[CommandExecutionAgent] Executing command with analysis: ${command}`);

        // Request approval if required
        if (options?.requiresApproval) {
            const approved = await this.requestCommandApproval(command, options);
            if (!approved) {
                throw new Error('Command execution not approved');
            }
        }

        let attempts = 0;
        const maxRetries = options?.maxRetries || 3;
        let lastError: Error | undefined;

        while (attempts <= maxRetries) {
            try {
                const result = await this.terminalManager.runCommand(command, {
                    workingDirectory: options?.workingDirectory
                });

                const interpretation = await this.interpretCommandResult(command, result);
                const suggestedActions = await this.generateActionSuggestions(command, result, interpretation);

                // Check if result matches expected outcome
                if (options?.expectedOutcome && options.expectedOutcome !== 'any') {
                    const actualOutcome = result.exitCode === 0 ? 'success' : 'failure';
                    if (actualOutcome !== options.expectedOutcome) {
                        throw new Error(`Expected ${options.expectedOutcome} but got ${actualOutcome}`);
                    }
                }

                this.emit('commandAnalyzed', { command, result, interpretation, suggestedActions });

                return { result, interpretation, suggestedActions };
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(String(error));
                attempts++;

                if (attempts <= maxRetries && options?.retryOnFailure) {
                    console.log(`[CommandExecutionAgent] Retrying command (attempt ${attempts}/${maxRetries}): ${command}`);
                    await this.delay(1000 * attempts); // Exponential backoff
                } else {
                    break;
                }
            }
        }

        throw lastError || new Error('Command execution failed');
    }

    /**
     * Run tests and analyze results intelligently
     */
    async executeTestsWithAnalysis(options?: {
        testFiles?: string[];
        coverage?: boolean;
        failFast?: boolean;
    }): Promise<{
        testResults: TestSuiteResult;
        analysis: TestAnalysis;
        recommendations: string[];
    }> {
        console.log('[CommandExecutionAgent] Executing tests with analysis');

        try {
            const testResults = await this.codeEvaluationEngine.executeTests(options);
            const analysis = await this.analyzeTestResults(testResults);
            const recommendations = await this.generateTestRecommendations(testResults, analysis);

            this.emit('testsAnalyzed', { testResults, analysis, recommendations });

            return { testResults, analysis, recommendations };
        } catch (error) {
            console.error('[CommandExecutionAgent] Test execution failed:', error);
            
            // Analyze the test failure
            const errorAnalysis = await this.analyzeTestError(error);
            const recommendations = await this.generateErrorRecommendations(error, errorAnalysis);

            this.emit('testExecutionFailed', { error, errorAnalysis, recommendations });
            
            throw error;
        }
    }

    /**
     * Perform comprehensive code analysis
     */
    async analyzeCodeWithInsights(files?: string[]): Promise<{
        analysisResults: CodeAnalysisResult[];
        insights: CodeInsights;
        actionItems: ActionItem[];
    }> {
        console.log('[CommandExecutionAgent] Analyzing code with insights');

        const analysisResults = await this.codeEvaluationEngine.analyzeCode(files);
        const insights = await this.generateCodeInsights(analysisResults);
        const actionItems = await this.generateActionItems(analysisResults, insights);

        this.emit('codeAnalyzed', { analysisResults, insights, actionItems });

        return { analysisResults, insights, actionItems };
    }

    /**
     * Get active workflow status
     */
    getWorkflowStatus(executionId: string): SmartWorkflowState | undefined {
        return this.activeWorkflows.get(executionId);
    }

    /**
     * Cancel active workflow
     */
    cancelWorkflow(executionId: string): boolean {
        const state = this.activeWorkflows.get(executionId);
        if (state && !state.isCompleted) {
            state.isCompleted = true;
            state.error = new Error('Workflow cancelled by user');
            
            this.emit('workflowCancelled', { executionId, state });
            return true;
        }
        
        return false;
    }

    private async executeWorkflowNodes(executionId: string, workflow: CommandExecutionNode[]): Promise<void> {
        const state = this.activeWorkflows.get(executionId)!;
        const nodeMap = new Map(workflow.map(node => [node.id, node]));

        while (!state.isCompleted && state.currentNode) {
            const currentNode = nodeMap.get(state.currentNode);
            if (!currentNode) {
                throw new Error(`Node ${state.currentNode} not found in workflow`);
            }

            console.log(`[CommandExecutionAgent] Executing node: ${currentNode.id}`);
            this.emit('nodeStarted', { executionId, node: currentNode, state });

            const startTime = Date.now();
            let result: WorkflowResult;

            try {
                const nodeResult = await this.executeNode(currentNode, state);
                const duration = Date.now() - startTime;

                result = {
                    nodeId: currentNode.id,
                    success: true,
                    result: nodeResult,
                    timestamp: new Date(),
                    duration
                };

                state.nodeResults.set(currentNode.id, result);
                this.emit('nodeCompleted', { executionId, node: currentNode, result, state });

                // Determine next node based on node type and result
                state.currentNode = this.getNextNode(currentNode, nodeResult, true);
            } catch (error) {
                const duration = Date.now() - startTime;
                
                result = {
                    nodeId: currentNode.id,
                    success: false,
                    error: error instanceof Error ? error.message : String(error),
                    timestamp: new Date(),
                    duration
                };

                state.nodeResults.set(currentNode.id, result);
                this.emit('nodeError', { executionId, node: currentNode, result, state, error });

                // Determine next node based on failure path
                state.currentNode = this.getNextNode(currentNode, error, false);
                
                // If no failure path, workflow fails
                if (!state.currentNode) {
                    throw error;
                }
            }
        }
    }

    private async executeNode(node: CommandExecutionNode, state: SmartWorkflowState): Promise<any> {
        switch (node.type) {
            case 'command':
                if (!node.command) {
                    throw new Error(`Command node ${node.id} has no command specified`);
                }
                
                const commandResult = await this.executeCommandWithAnalysis(node.command, {
                    requiresApproval: node.metadata.requiresApproval,
                    retryOnFailure: true,
                    maxRetries: node.metadata.retryCount || 3
                });
                
                return commandResult;

            case 'test':
                const testResult = await this.executeTestsWithAnalysis();
                return testResult;

            case 'analysis':
                const analysisResult = await this.analyzeCodeWithInsights();
                return analysisResult;

            case 'approval':
                const approved = await this.requestApproval(node.metadata.description, state.context);
                if (!approved) {
                    throw new Error('Approval required but not granted');
                }
                return { approved: true };

            case 'conditional':
                if (!node.condition) {
                    throw new Error(`Conditional node ${node.id} has no condition specified`);
                }
                
                const conditionResult = node.condition(state.context);
                return { conditionMet: conditionResult };

            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    private getNextNode(currentNode: CommandExecutionNode, result: any, success: boolean): string | undefined {
        if (success && currentNode.successPath) {
            return currentNode.successPath;
        } else if (!success && currentNode.failurePath) {
            return currentNode.failurePath;
        }
        
        // No explicit path, workflow ends
        return undefined;
    }

    private async interpretCommandResult(command: string, result: TerminalResult): Promise<CommandInterpretation> {
        const interpretation: CommandInterpretation = {
            command,
            exitCode: result.exitCode,
            status: result.exitCode === 0 ? 'success' : 'failure',
            category: this.categorizeCommand(command),
            confidence: 0.8,
            summary: '',
            details: []
        };

        // Analyze output for common patterns
        const output = result.output.toLowerCase();

        if (interpretation.category === 'test') {
            interpretation.summary = this.analyzeTestOutput(result.output);
        } else if (interpretation.category === 'build') {
            interpretation.summary = this.analyzeBuildOutput(result.output);
        } else if (interpretation.category === 'dependency') {
            interpretation.summary = this.analyzeDependencyOutput(result.output);
        } else {
            interpretation.summary = result.exitCode === 0 ? 'Command executed successfully' : 'Command failed';
        }

        // Extract details from output
        if (output.includes('error')) {
            interpretation.details.push('Errors detected in output');
        }
        if (output.includes('warning')) {
            interpretation.details.push('Warnings detected in output');
        }
        if (output.includes('deprecated')) {
            interpretation.details.push('Deprecated features used');
        }

        return interpretation;
    }

    private categorizeCommand(command: string): 'test' | 'build' | 'dependency' | 'lint' | 'deploy' | 'other' {
        if (command.includes('test') || command.includes('jest') || command.includes('mocha')) {
            return 'test';
        } else if (command.includes('build') || command.includes('compile') || command.includes('tsc')) {
            return 'build';
        } else if (command.includes('install') || command.includes('update') || command.includes('npm') || command.includes('yarn')) {
            return 'dependency';
        } else if (command.includes('lint') || command.includes('eslint') || command.includes('prettier')) {
            return 'lint';
        } else if (command.includes('deploy') || command.includes('publish')) {
            return 'deploy';
        } else {
            return 'other';
        }
    }

    private analyzeTestOutput(output: string): string {
        if (output.includes('0 failing')) {
            return 'All tests passed successfully';
        } else if (output.includes('failing')) {
            const failMatch = output.match(/(\d+) failing/);
            if (failMatch) {
                return `${failMatch[1]} test(s) failed`;
            }
            return 'Some tests failed';
        } else {
            return 'Test execution completed';
        }
    }

    private analyzeBuildOutput(output: string): string {
        if (output.includes('built successfully')) {
            return 'Build completed successfully';
        } else if (output.includes('error')) {
            return 'Build failed with errors';
        } else if (output.includes('warning')) {
            return 'Build completed with warnings';
        } else {
            return 'Build process completed';
        }
    }

    private analyzeDependencyOutput(output: string): string {
        if (output.includes('added') && output.includes('packages')) {
            const addedMatch = output.match(/added (\d+) packages/);
            if (addedMatch) {
                return `Successfully installed ${addedMatch[1]} packages`;
            }
            return 'Dependencies installed successfully';
        } else if (output.includes('up to date')) {
            return 'All dependencies are up to date';
        } else if (output.includes('vulnerabilities')) {
            return 'Dependencies installed with security vulnerabilities detected';
        } else {
            return 'Dependency operation completed';
        }
    }

    private async generateActionSuggestions(command: string, result: TerminalResult, interpretation: CommandInterpretation): Promise<string[]> {
        const suggestions: string[] = [];

        if (result.exitCode !== 0) {
            suggestions.push('Review error output for specific issues');
            suggestions.push('Check command syntax and parameters');
        }

        if (interpretation.category === 'test' && result.exitCode !== 0) {
            suggestions.push('Run individual failing tests for more details');
            suggestions.push('Check test setup and dependencies');
        }

        if (interpretation.category === 'build' && result.exitCode !== 0) {
            suggestions.push('Check for syntax errors in source files');
            suggestions.push('Verify build configuration');
        }

        if (interpretation.category === 'dependency') {
            suggestions.push('Clear node_modules and reinstall if issues persist');
            suggestions.push('Check for package version conflicts');
        }

        return suggestions;
    }

    private async analyzeTestResults(results: TestSuiteResult): Promise<TestAnalysis> {
        const analysis: TestAnalysis = {
            overallHealth: 'good',
            coverage: results.coverage ? {
                overall: (results.coverage.lines.percentage + results.coverage.functions.percentage) / 2,
                recommendations: []
            } : undefined,
            trends: {
                failureRate: results.failedTests / results.totalTests,
                averageDuration: results.duration / results.totalTests
            },
            riskAreas: []
        };

        // Determine overall health
        if (results.failedTests === 0) {
            analysis.overallHealth = 'excellent';
        } else if (results.failedTests / results.totalTests < 0.1) {
            analysis.overallHealth = 'good';
        } else if (results.failedTests / results.totalTests < 0.3) {
            analysis.overallHealth = 'fair';
        } else {
            analysis.overallHealth = 'poor';
        }

        // Analyze coverage
        if (analysis.coverage) {
            if (analysis.coverage.overall < 60) {
                analysis.coverage.recommendations.push('Increase test coverage to at least 80%');
            }
            if (results.coverage!.functions.percentage < 70) {
                analysis.coverage.recommendations.push('Add tests for uncovered functions');
            }
        }

        // Identify risk areas
        const slowTests = results.tests.filter(t => t.duration > 1000);
        if (slowTests.length > 0) {
            analysis.riskAreas.push(`${slowTests.length} slow tests detected (>1s)`);
        }

        const flakyTests = results.tests.filter(t => t.testName.includes('flaky') || t.error?.includes('timeout'));
        if (flakyTests.length > 0) {
            analysis.riskAreas.push(`${flakyTests.length} potentially flaky tests`);
        }

        return analysis;
    }

    private async generateTestRecommendations(results: TestSuiteResult, analysis: TestAnalysis): Promise<string[]> {
        const recommendations: string[] = [];

        if (results.failedTests > 0) {
            recommendations.push(`Fix ${results.failedTests} failing test(s)`);
        }

        if (analysis.coverage && analysis.coverage.overall < 80) {
            recommendations.push('Increase test coverage');
        }

        if (analysis.trends.averageDuration > 100) {
            recommendations.push('Optimize test performance');
        }

        if (analysis.riskAreas.length > 0) {
            recommendations.push('Address identified risk areas');
        }

        return recommendations;
    }

    private async generateCodeInsights(results: CodeAnalysisResult[]): Promise<CodeInsights> {
        const insights: CodeInsights = {
            overallQuality: 'good',
            maintainabilityTrends: [],
            securityRisks: [],
            performanceIssues: [],
            codeSmells: []
        };

        let totalMaintainability = 0;
        let totalComplexity = 0;
        let totalIssues = 0;

        for (const result of results) {
            totalMaintainability += result.metrics.maintainabilityIndex;
            totalComplexity += result.metrics.complexity;
            totalIssues += result.issues.length;

            // Identify security risks
            const securityIssues = result.issues.filter(issue => 
                issue.rule.includes('security') || 
                issue.message.toLowerCase().includes('security')
            );
            insights.securityRisks.push(...securityIssues.map(issue => issue.message));

            // Identify performance issues
            const performanceIssues = result.issues.filter(issue => 
                issue.rule.includes('performance') || 
                issue.message.toLowerCase().includes('performance')
            );
            insights.performanceIssues.push(...performanceIssues.map(issue => issue.message));

            // Identify code smells
            if (result.metrics.complexity > 10) {
                insights.codeSmells.push(`High complexity in ${result.file}`);
            }
            if (result.metrics.maintainabilityIndex < 70) {
                insights.codeSmells.push(`Low maintainability in ${result.file}`);
            }
        }

        // Calculate overall quality
        const avgMaintainability = totalMaintainability / results.length;
        const avgComplexity = totalComplexity / results.length;
        const avgIssues = totalIssues / results.length;

        if (avgMaintainability > 85 && avgComplexity < 5 && avgIssues < 2) {
            insights.overallQuality = 'excellent';
        } else if (avgMaintainability > 70 && avgComplexity < 10 && avgIssues < 5) {
            insights.overallQuality = 'good';
        } else if (avgMaintainability > 50 && avgComplexity < 15 && avgIssues < 10) {
            insights.overallQuality = 'fair';
        } else {
            insights.overallQuality = 'poor';
        }

        return insights;
    }

    private async generateActionItems(results: CodeAnalysisResult[], insights: CodeInsights): Promise<ActionItem[]> {
        const actionItems: ActionItem[] = [];

        // High priority issues
        for (const result of results) {
            const criticalIssues = result.issues.filter(issue => issue.severity === 'error');
            if (criticalIssues.length > 0) {
                actionItems.push({
                    id: `critical_${result.file}`,
                    title: `Fix ${criticalIssues.length} critical error(s) in ${result.file}`,
                    description: criticalIssues.map(issue => issue.message).join('; '),
                    priority: 'high',
                    category: 'error',
                    estimatedEffort: criticalIssues.length * 15, // 15 minutes per error
                    file: result.file
                });
            }
        }

        // Security risks
        if (insights.securityRisks.length > 0) {
            actionItems.push({
                id: 'security_risks',
                title: 'Address security vulnerabilities',
                description: insights.securityRisks.join('; '),
                priority: 'high',
                category: 'security',
                estimatedEffort: insights.securityRisks.length * 30 // 30 minutes per security issue
            });
        }

        // Performance issues
        if (insights.performanceIssues.length > 0) {
            actionItems.push({
                id: 'performance_issues',
                title: 'Optimize performance issues',
                description: insights.performanceIssues.join('; '),
                priority: 'medium',
                category: 'performance',
                estimatedEffort: insights.performanceIssues.length * 45 // 45 minutes per performance issue
            });
        }

        // Code quality improvements
        if (insights.codeSmells.length > 0) {
            actionItems.push({
                id: 'code_quality',
                title: 'Improve code quality',
                description: insights.codeSmells.join('; '),
                priority: 'low',
                category: 'quality',
                estimatedEffort: insights.codeSmells.length * 20 // 20 minutes per code smell
            });
        }

        return actionItems.sort((a, b) => {
            const priorityOrder = { high: 3, medium: 2, low: 1 };
            return priorityOrder[b.priority] - priorityOrder[a.priority];
        });
    }

    private async handleWorkflowError(executionId: string, error: any): Promise<void> {
        // This would integrate with ErrorRecoveryManager
        console.log(`[CommandExecutionAgent] Handling workflow error for ${executionId}:`, error);
        this.emit('workflowErrorRequiresRecovery', { executionId, error });
    }

    private async requestCommandApproval(command: string, options: any): Promise<boolean> {
        const result = await vscode.window.showWarningMessage(
            `Execute command: "${command}"?`,
            { modal: true },
            'Execute',
            'Cancel'
        );
        
        return result === 'Execute';
    }

    private async requestApproval(description: string, context: any): Promise<boolean> {
        const result = await vscode.window.showInformationMessage(
            `Approval required: ${description}`,
            { modal: true },
            'Approve',
            'Reject'
        );
        
        return result === 'Approve';
    }

    private async analyzeTestError(error: any): Promise<any> {
        // Analyze test execution errors
        return {
            type: 'test_execution_error',
            message: error instanceof Error ? error.message : String(error)
        };
    }

    private async generateErrorRecommendations(error: any, analysis: any): Promise<string[]> {
        return [
            'Check test setup and configuration',
            'Verify test dependencies are installed',
            'Review error logs for specific issues'
        ];
    }

    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    private generateExecutionId(): string {
        return `exec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    private initializeDefaultWorkflows(): void {
        // Development workflow
        this.workflows.set('development', [
            {
                id: 'install_deps',
                type: 'command',
                command: 'npm install',
                successPath: 'run_tests',
                failurePath: 'fix_dependencies',
                metadata: {
                    description: 'Install project dependencies',
                    requiresApproval: false
                }
            },
            {
                id: 'run_tests',
                type: 'test',
                successPath: 'analyze_code',
                failurePath: 'fix_tests',
                metadata: {
                    description: 'Run test suite'
                }
            },
            {
                id: 'analyze_code',
                type: 'analysis',
                successPath: undefined,
                failurePath: 'fix_code_issues',
                metadata: {
                    description: 'Analyze code quality'
                }
            },
            {
                id: 'fix_dependencies',
                type: 'approval',
                successPath: 'install_deps',
                failurePath: undefined,
                metadata: {
                    description: 'Fix dependency issues',
                    requiresApproval: true
                }
            },
            {
                id: 'fix_tests',
                type: 'approval',
                successPath: 'run_tests',
                failurePath: undefined,
                metadata: {
                    description: 'Fix failing tests',
                    requiresApproval: true
                }
            },
            {
                id: 'fix_code_issues',
                type: 'approval',
                successPath: undefined,
                failurePath: undefined,
                metadata: {
                    description: 'Fix code quality issues',
                    requiresApproval: true
                }
            }
        ]);

        // CI/CD workflow
        this.workflows.set('ci_cd', [
            {
                id: 'checkout_code',
                type: 'command',
                command: 'git pull origin main',
                successPath: 'install_deps',
                failurePath: 'fix_git_issues',
                metadata: {
                    description: 'Checkout latest code'
                }
            },
            {
                id: 'install_deps',
                type: 'command',
                command: 'npm ci',
                successPath: 'run_tests',
                failurePath: 'fix_dependencies',
                metadata: {
                    description: 'Install dependencies'
                }
            },
            {
                id: 'run_tests',
                type: 'test',
                successPath: 'build_project',
                failurePath: 'test_failure',
                metadata: {
                    description: 'Run test suite'
                }
            },
            {
                id: 'build_project',
                type: 'command',
                command: 'npm run build',
                successPath: 'deploy',
                failurePath: 'build_failure',
                metadata: {
                    description: 'Build project'
                }
            },
            {
                id: 'deploy',
                type: 'command',
                command: 'npm run deploy',
                successPath: undefined,
                failurePath: 'deployment_failure',
                metadata: {
                    description: 'Deploy application',
                    requiresApproval: true
                }
            }
        ]);
    }
}

// Type definitions for the analysis results
interface CommandInterpretation {
    command: string;
    exitCode: number;
    status: 'success' | 'failure';
    category: 'test' | 'build' | 'dependency' | 'lint' | 'deploy' | 'other';
    confidence: number;
    summary: string;
    details: string[];
}

interface TestAnalysis {
    overallHealth: 'excellent' | 'good' | 'fair' | 'poor';
    coverage?: {
        overall: number;
        recommendations: string[];
    };
    trends: {
        failureRate: number;
        averageDuration: number;
    };
    riskAreas: string[];
}

interface CodeInsights {
    overallQuality: 'excellent' | 'good' | 'fair' | 'poor';
    maintainabilityTrends: string[];
    securityRisks: string[];
    performanceIssues: string[];
    codeSmells: string[];
}

interface ActionItem {
    id: string;
    title: string;
    description: string;
    priority: 'high' | 'medium' | 'low';
    category: 'error' | 'security' | 'performance' | 'quality';
    estimatedEffort: number; // in minutes
    file?: string;
}
