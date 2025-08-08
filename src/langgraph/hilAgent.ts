import * as vscode from 'vscode';
import { SmartEditNode, EditContext } from './smartEditNode';
import { TaskPlanningManager, Task } from '../planning/taskPlanningManager';
import { ApprovalManager } from '../hil/approvalManager';

export interface AgentState {
    instruction: string;
    editor: vscode.TextEditor;
    strategy?: any;
    result?: boolean;
    error?: string;
    planId?: string;
    currentTaskId?: string;
    checkpointState?: any;
}

export class HILLangGraphAgent {
    private smartEditNode: SmartEditNode;
    private planningManager: TaskPlanningManager;
    private approvalManager: ApprovalManager;
    private isProcessing: boolean = false;
    private currentState: AgentState | null = null;

    constructor(
        smartEditNode: SmartEditNode,
        planningManager: TaskPlanningManager,
        approvalManager: ApprovalManager
    ) {
        this.smartEditNode = smartEditNode;
        this.planningManager = planningManager;
        this.approvalManager = approvalManager;
    }

    /**
     * Main entry point for processing smart edit requests with HIL
     */
    async processSmartEdit(editor: vscode.TextEditor, instruction: string): Promise<boolean> {
        if (this.isProcessing) {
            vscode.window.showWarningMessage('Another edit operation is in progress');
            return false;
        }

        this.isProcessing = true;

        try {
            // Initialize agent state
            const state: AgentState = {
                instruction,
                editor
            };
            this.currentState = state;

            // Create task plan for complex instructions
            const plan = await this.planningManager.createPlan(instruction);
            state.planId = plan.id;

            // Start plan execution with HIL checkpoints
            const result = await this.executeWorkflowWithHIL(state);
            
            if (result) {
                vscode.window.showInformationMessage('Smart edit completed successfully');
            } else {
                vscode.window.showErrorMessage('Smart edit failed or was cancelled');
            }

            return result;
        } catch (error) {
            vscode.window.showErrorMessage(`Smart edit error: ${error}`);
            return false;
        } finally {
            this.isProcessing = false;
            this.currentState = null;
        }
    }

    /**
     * Execute workflow with Human-in-the-Loop checkpoints
     */
    private async executeWorkflowWithHIL(state: AgentState): Promise<boolean> {
        try {
            // Step 1: Plan approval checkpoint
            const planApproved = await this.requestPlanApproval(state);
            if (!planApproved) {
                return false;
            }

            // Step 2: Start plan execution
            if (state.planId) {
                await this.planningManager.startPlan(state.planId);
            }

            // Step 3: Execute with task-level approvals
            const result = await this.executeWithTaskApprovals(state);
            
            return result;
        } catch (error) {
            state.error = error instanceof Error ? error.message : String(error);
            
            // Save checkpoint for recovery
            await this.saveCheckpoint(state);
            
            throw error;
        }
    }

    /**
     * Request approval for the overall plan
     */
    private async requestPlanApproval(state: AgentState): Promise<boolean> {
        const plan = state.planId ? this.planningManager.getPlans().find(p => p.id === state.planId) : null;
        
        if (!plan) {
            return false;
        }

        // Show plan overview to user
        const approval = await vscode.window.showInformationMessage(
            `Plan: ${plan.title}\n\nThis will execute ${plan.tasks.length} tasks. Estimated time: ${plan.estimatedTotalTime} minutes.\n\nProceed with execution?`,
            { modal: true },
            'Approve Plan',
            'View Details',
            'Cancel'
        );

        if (approval === 'View Details') {
            // Show detailed plan view
            await this.showPlanDetails(plan);
            
            // Ask again after showing details
            const finalApproval = await vscode.window.showInformationMessage(
                'After reviewing the plan details, do you approve execution?',
                { modal: true },
                'Approve',
                'Cancel'
            );
            
            return finalApproval === 'Approve';
        }

        return approval === 'Approve Plan';
    }

    /**
     * Execute workflow with task-level approval checkpoints
     */
    private async executeWithTaskApprovals(state: AgentState): Promise<boolean> {
        const plan = state.planId ? this.planningManager.getPlans().find(p => p.id === state.planId) : null;
        
        if (!plan) {
            return false;
        }

        // Execute tasks with approval gates
        for (const task of plan.tasks) {
            if (plan.status === 'paused' || !this.isProcessing) {
                // Execution was paused or cancelled
                return false;
            }

            state.currentTaskId = task.id;
            
            try {
                // Task approval checkpoint
                if (task.metadata.requiresApproval) {
                    const taskApproved = await this.requestTaskApproval(task);
                    if (!taskApproved) {
                        await this.planningManager.pausePlan(plan.id);
                        return false;
                    }
                }

                // Execute task with monitoring
                const taskResult = await this.executeTaskWithMonitoring(task, state);
                
                if (!taskResult) {
                    // Task failed, ask user what to do
                    const choice = await vscode.window.showErrorMessage(
                        `Task "${task.title}" failed. What would you like to do?`,
                        'Retry Task',
                        'Skip Task',
                        'Pause Plan',
                        'Cancel Plan'
                    );

                    switch (choice) {
                        case 'Retry Task':
                            // Retry the current task
                            continue;
                        case 'Skip Task':
                            // Mark as completed and continue
                            task.status = 'completed';
                            continue;
                        case 'Pause Plan':
                            await this.planningManager.pausePlan(plan.id);
                            return false;
                        case 'Cancel Plan':
                        default:
                            return false;
                    }
                }

                // Save checkpoint after each successful task
                await this.saveCheckpoint(state);
                
            } catch (error) {
                vscode.window.showErrorMessage(`Task execution error: ${error}`);
                
                // Offer recovery options
                const recovery = await vscode.window.showErrorMessage(
                    'An error occurred. Would you like to save progress and pause?',
                    'Save & Pause',
                    'Continue',
                    'Cancel'
                );

                if (recovery === 'Save & Pause') {
                    await this.saveCheckpoint(state);
                    await this.planningManager.pausePlan(plan.id);
                    return false;
                } else if (recovery === 'Cancel') {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * Request approval for individual task
     */
    private async requestTaskApproval(task: Task): Promise<boolean> {
        let message = `Execute task: ${task.title}?\n\n${task.description}`;
        
        if (task.metadata.isDestructive) {
            message += '\n\n⚠️ WARNING: This is a destructive operation!';
        }

        const approval = await vscode.window.showWarningMessage(
            message,
            { modal: true },
            'Approve',
            'Skip',
            'Pause Plan'
        );

        if (approval === 'Skip') {
            task.status = 'completed'; // Mark as completed but skipped
            return false;
        } else if (approval === 'Pause Plan') {
            if (task.id) {
                const plan = this.planningManager.getPlans().find(p => 
                    p.tasks.some(t => t.id === task.id)
                );
                if (plan) {
                    await this.planningManager.pausePlan(plan.id);
                }
            }
            return false;
        }

        return approval === 'Approve';
    }

    /**
     * Execute task with real-time monitoring
     */
    private async executeTaskWithMonitoring(task: Task, state: AgentState): Promise<boolean> {
        // Create edit context
        const context = await this.createEditContext(state);

        // Show task execution UI
        vscode.window.showInformationMessage(`Executing: ${task.title}`);

        try {
            // Simulate task execution with progress updates
            // In a real implementation, this would call the actual edit operations
            
            task.status = 'in-progress';
            task.startTime = new Date();
            
            // For demo purposes, simulate different types of operations
            switch (task.metadata.operationType) {
                case 'edit':
                    return await this.executeEditTask(task, context);
                case 'create':
                    return await this.executeCreateTask(task, context);
                case 'delete':
                    return await this.executeDeleteTask(task, context);
                case 'refactor':
                    return await this.executeRefactorTask(task, context);
                default:
                    return await this.executeGenericTask(task, context);
            }
        } catch (error) {
            task.status = 'failed';
            task.result = {
                success: false,
                message: `Task execution failed: ${error}`
            };
            return false;
        }
    }

    /**
     * Execute edit task
     */
    private async executeEditTask(task: Task, context: EditContext): Promise<boolean> {
        // Analyze what needs to be edited
        const strategy = await this.smartEditNode.analyzeEditInstruction(context);
        
        // Request approval for the specific edit
        if (strategy.requiresApproval) {
            // This would integrate with the ApprovalManager for file changes
            // For now, simulate approval
            const approved = await vscode.window.showInformationMessage(
                `Apply edit: ${strategy.description}?`,
                'Approve',
                'Reject'
            );
            
            if (approved !== 'Approve') {
                return false;
            }
        }

        // Execute the edit
        const result = await this.smartEditNode.executeStrategy(strategy, context);
        
        task.status = result ? 'completed' : 'failed';
        task.endTime = new Date();
        task.result = {
            success: result,
            message: result ? 'Edit completed successfully' : 'Edit failed'
        };

        return result;
    }

    /**
     * Execute create task
     */
    private async executeCreateTask(task: Task, context: EditContext): Promise<boolean> {
        // Simulate creating new code
        await this.delay(1000); // Simulate work
        
        task.status = 'completed';
        task.endTime = new Date();
        task.result = {
            success: true,
            message: 'New code created successfully'
        };

        return true;
    }

    /**
     * Execute delete task (always requires approval)
     */
    private async executeDeleteTask(task: Task, context: EditContext): Promise<boolean> {
        // Always require approval for deletions
        const approved = await vscode.window.showWarningMessage(
            `⚠️ Delete operation: ${task.description}\n\nThis action cannot be undone!`,
            { modal: true },
            'Confirm Delete',
            'Cancel'
        );

        if (approved !== 'Confirm Delete') {
            return false;
        }

        // Simulate deletion
        await this.delay(500);
        
        task.status = 'completed';
        task.endTime = new Date();
        task.result = {
            success: true,
            message: 'Code deleted successfully'
        };

        return true;
    }

    /**
     * Execute refactor task
     */
    private async executeRefactorTask(task: Task, context: EditContext): Promise<boolean> {
        // Simulate refactoring
        await this.delay(2000); // Refactoring takes longer
        
        task.status = 'completed';
        task.endTime = new Date();
        task.result = {
            success: true,
            message: 'Code refactored successfully'
        };

        return true;
    }

    /**
     * Execute generic task
     */
    private async executeGenericTask(task: Task, context: EditContext): Promise<boolean> {
        // Simulate generic task execution
        await this.delay(1000);
        
        task.status = 'completed';
        task.endTime = new Date();
        task.result = {
            success: true,
            message: 'Task completed successfully'
        };

        return true;
    }

    /**
     * Create edit context from current state
     */
    private async createEditContext(state: AgentState): Promise<EditContext> {
        const editor = state.editor;
        const selection = editor.selection;
        const cursorPosition = selection.active;

        const context: EditContext = {
            instruction: state.instruction,
            editor,
            cursorPosition,
            documentContext: await this.smartEditNode.getDocumentContext(editor, cursorPosition)
        };

        // Add selected text if available
        if (!selection.isEmpty) {
            context.selectedText = editor.document.getText(selection);
        }

        return context;
    }

    /**
     * Show detailed plan view
     */
    private async showPlanDetails(plan: any): Promise<void> {
        const panel = vscode.window.createWebviewPanel(
            'planDetails',
            `Plan: ${plan.title}`,
            vscode.ViewColumn.Two,
            { enableScripts: false }
        );

        panel.webview.html = `
            <!DOCTYPE html>
            <html>
            <body style="font-family: var(--vscode-font-family); padding: 20px;">
                <h1>${plan.title}</h1>
                <p>${plan.description}</p>
                <h2>Tasks (${plan.tasks.length}):</h2>
                <ol>
                    ${plan.tasks.map((task: any) => `
                        <li>
                            <strong>${task.title}</strong> (${task.estimatedTime} min)
                            <br><em>${task.description}</em>
                            ${task.metadata.isDestructive ? '<br><span style="color: red;">⚠️ Destructive</span>' : ''}
                            ${task.metadata.requiresApproval ? '<br><span style="color: orange;">👤 Requires Approval</span>' : ''}
                        </li>
                    `).join('')}
                </ol>
                <p><strong>Total Estimated Time:</strong> ${plan.estimatedTotalTime} minutes</p>
            </body>
            </html>
        `;
    }

    /**
     * Save checkpoint state for recovery
     */
    private async saveCheckpoint(state: AgentState): Promise<void> {
        const checkpoint = {
            timestamp: new Date(),
            instruction: state.instruction,
            planId: state.planId,
            currentTaskId: state.currentTaskId,
            error: state.error
        };

        // In a real implementation, this would save to persistent storage
        state.checkpointState = checkpoint;
        
        vscode.window.showInformationMessage('Progress checkpoint saved');
    }

    /**
     * Resume from checkpoint
     */
    async resumeFromCheckpoint(checkpointState: any): Promise<boolean> {
        if (!checkpointState || !checkpointState.planId) {
            vscode.window.showErrorMessage('No valid checkpoint found');
            return false;
        }

        try {
            // Resume plan execution
            const success = await this.planningManager.resumePlan(checkpointState.planId);
            
            if (success) {
                vscode.window.showInformationMessage('Resumed from checkpoint successfully');
            } else {
                vscode.window.showErrorMessage('Failed to resume from checkpoint');
            }

            return success;
        } catch (error) {
            vscode.window.showErrorMessage(`Resume failed: ${error}`);
            return false;
        }
    }

    /**
     * Pause current execution
     */
    async pauseExecution(): Promise<void> {
        if (this.currentState?.planId) {
            await this.planningManager.pausePlan(this.currentState.planId);
            await this.saveCheckpoint(this.currentState);
        }
        
        this.isProcessing = false;
        vscode.window.showInformationMessage('Execution paused. Progress has been saved.');
    }

    /**
     * Cancel current execution
     */
    async cancelExecution(): Promise<void> {
        this.isProcessing = false;
        
        if (this.currentState?.planId) {
            const plan = this.planningManager.getPlans().find(p => p.id === this.currentState!.planId);
            if (plan) {
                plan.status = 'cancelled';
            }
        }
        
        vscode.window.showInformationMessage('Execution cancelled');
    }

    /**
     * Get current processing status
     */
    getStatus(): { 
        isProcessing: boolean; 
        currentPlan?: string; 
        currentTask?: string; 
    } {
        return {
            isProcessing: this.isProcessing,
            currentPlan: this.currentState?.planId,
            currentTask: this.currentState?.currentTaskId
        };
    }

    /**
     * Utility delay function
     */
    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}
