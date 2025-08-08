import * as vscode from 'vscode';

export interface Task {
    id: string;
    title: string;
    description: string;
    status: 'pending' | 'in-progress' | 'completed' | 'failed' | 'paused';
    priority: 'low' | 'medium' | 'high' | 'critical';
    dependencies: string[]; // Task IDs that must complete before this task
    estimatedTime: number; // in minutes
    actualTime?: number; // in minutes
    startTime?: Date;
    endTime?: Date;
    subtasks: Task[];
    metadata: {
        filesPaths?: string[];
        operationType?: 'edit' | 'create' | 'delete' | 'refactor';
        requiresApproval?: boolean;
        isDestructive?: boolean;
    };
    progress: number; // 0-100
    result?: {
        success: boolean;
        message: string;
        output?: any;
    };
}

export interface TaskPlan {
    id: string;
    title: string;
    description: string;
    tasks: Task[];
    status: 'draft' | 'active' | 'paused' | 'completed' | 'cancelled';
    createdAt: Date;
    updatedAt: Date;
    estimatedTotalTime: number;
    actualTotalTime?: number;
    progress: number; // 0-100
    currentTaskId?: string;
}

export class TaskPlanningManager {
    private plans: Map<string, TaskPlan> = new Map();
    private activePlan: TaskPlan | null = null;
    private context: vscode.ExtensionContext;
    
    // Event emitters
    private onPlanCreatedEmitter = new vscode.EventEmitter<TaskPlan>();
    private onPlanUpdatedEmitter = new vscode.EventEmitter<TaskPlan>();
    private onTaskUpdatedEmitter = new vscode.EventEmitter<{ plan: TaskPlan; task: Task }>();
    private onPlanCompletedEmitter = new vscode.EventEmitter<TaskPlan>();
    
    public readonly onPlanCreated = this.onPlanCreatedEmitter.event;
    public readonly onPlanUpdated = this.onPlanUpdatedEmitter.event;
    public readonly onTaskUpdated = this.onTaskUpdatedEmitter.event;
    public readonly onPlanCompleted = this.onPlanCompletedEmitter.event;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.loadPlans();
        
        // Set initial context
        vscode.commands.executeCommand('setContext', 'cursor-agent.hasActivePlan', false);
    }

    /**
     * Create a new task plan from user input
     */
    async createPlan(userRequest: string): Promise<TaskPlan> {
        const plan = await this.decomposeProblem(userRequest);
        this.plans.set(plan.id, plan);
        this.savePlans();
        
        this.onPlanCreatedEmitter.fire(plan);
        
        return plan;
    }

    /**
     * Decompose a complex problem into manageable tasks
     */
    private async decomposeProblem(userRequest: string): Promise<TaskPlan> {
        // This is a simplified decomposition. In a real implementation,
        // you would use AI/ML to analyze the request and create appropriate tasks
        
        const planId = this.generateId();
        const plan: TaskPlan = {
            id: planId,
            title: this.extractTitleFromRequest(userRequest),
            description: userRequest,
            tasks: [],
            status: 'draft',
            createdAt: new Date(),
            updatedAt: new Date(),
            estimatedTotalTime: 0,
            progress: 0
        };

        // Example decomposition logic
        const tasks = await this.analyzeAndCreateTasks(userRequest);
        plan.tasks = tasks;
        plan.estimatedTotalTime = tasks.reduce((total, task) => total + task.estimatedTime, 0);

        return plan;
    }

    /**
     * Analyze user request and create appropriate tasks
     */
    private async analyzeAndCreateTasks(userRequest: string): Promise<Task[]> {
        const tasks: Task[] = [];
        const keywords = userRequest.toLowerCase();
        
        // Simple keyword-based task creation
        // In a real implementation, this would use NLP and code analysis
        
        if (keywords.includes('refactor') || keywords.includes('restructure')) {
            tasks.push(this.createTask('Analyze current code structure', 'refactor', 15));
            tasks.push(this.createTask('Plan refactoring approach', 'refactor', 10));
            tasks.push(this.createTask('Apply refactoring changes', 'refactor', 30, true));
            tasks.push(this.createTask('Verify refactoring results', 'refactor', 10));
        }
        
        if (keywords.includes('add') || keywords.includes('implement') || keywords.includes('create')) {
            tasks.push(this.createTask('Analyze requirements', 'create', 10));
            tasks.push(this.createTask('Design implementation', 'create', 15));
            tasks.push(this.createTask('Implement new code', 'create', 25, true));
            tasks.push(this.createTask('Test implementation', 'create', 15));
        }
        
        if (keywords.includes('fix') || keywords.includes('bug') || keywords.includes('error')) {
            tasks.push(this.createTask('Identify bug location', 'edit', 10));
            tasks.push(this.createTask('Analyze bug cause', 'edit', 15));
            tasks.push(this.createTask('Implement bug fix', 'edit', 20, true));
            tasks.push(this.createTask('Verify bug fix', 'edit', 10));
        }
        
        if (keywords.includes('delete') || keywords.includes('remove')) {
            tasks.push(this.createTask('Identify code to remove', 'delete', 5));
            tasks.push(this.createTask('Check dependencies', 'delete', 10));
            tasks.push(this.createTask('Remove code safely', 'delete', 15, true, true));
            tasks.push(this.createTask('Verify removal', 'delete', 5));
        }
        
        // If no specific patterns matched, create generic tasks
        if (tasks.length === 0) {
            tasks.push(this.createTask('Analyze request', 'edit', 10));
            tasks.push(this.createTask('Plan implementation', 'edit', 15));
            tasks.push(this.createTask('Execute changes', 'edit', 30, true));
            tasks.push(this.createTask('Verify results', 'edit', 10));
        }

        return tasks;
    }

    /**
     * Create a task with given parameters
     */
    private createTask(
        title: string,
        operationType: 'edit' | 'create' | 'delete' | 'refactor',
        estimatedTime: number,
        requiresApproval: boolean = false,
        isDestructive: boolean = false
    ): Task {
        return {
            id: this.generateId(),
            title,
            description: title,
            status: 'pending',
            priority: isDestructive ? 'high' : 'medium',
            dependencies: [],
            estimatedTime,
            subtasks: [],
            metadata: {
                operationType,
                requiresApproval,
                isDestructive
            },
            progress: 0
        };
    }

    /**
     * Start executing a plan
     */
    async startPlan(planId: string): Promise<boolean> {
        const plan = this.plans.get(planId);
        if (!plan) {
            return false;
        }

        if (this.activePlan && this.activePlan.status === 'active') {
            const shouldSwitch = await this.confirmPlanSwitch();
            if (!shouldSwitch) {
                return false;
            }
            
            // Pause current plan
            await this.pausePlan(this.activePlan.id);
        }

        plan.status = 'active';
        plan.updatedAt = new Date();
        this.activePlan = plan;
        
        // Update context for UI
        vscode.commands.executeCommand('setContext', 'cursor-agent.hasActivePlan', true);
        
        this.savePlans();
        this.onPlanUpdatedEmitter.fire(plan);
        
        // Start executing tasks
        await this.executeNextTask(plan);
        
        return true;
    }

    /**
     * Execute the next available task in the plan
     */
    private async executeNextTask(plan: TaskPlan): Promise<void> {
        const nextTask = this.findNextExecutableTask(plan);
        
        if (!nextTask) {
            // No more tasks to execute, plan is complete
            await this.completePlan(plan);
            return;
        }

        plan.currentTaskId = nextTask.id;
        nextTask.status = 'in-progress';
        nextTask.startTime = new Date();
        
        plan.updatedAt = new Date();
        this.savePlans();
        
        this.onTaskUpdatedEmitter.fire({ plan, task: nextTask });
        
        try {
            // Show task execution UI
            await this.showTaskExecutionUI(plan, nextTask);
            
            // Execute the task (this would integrate with the actual execution logic)
            const success = await this.executeTask(plan, nextTask);
            
            if (success) {
                nextTask.status = 'completed';
                nextTask.progress = 100;
                nextTask.endTime = new Date();
                nextTask.actualTime = Math.floor((nextTask.endTime.getTime() - nextTask.startTime!.getTime()) / 60000);
                nextTask.result = {
                    success: true,
                    message: 'Task completed successfully'
                };
            } else {
                nextTask.status = 'failed';
                nextTask.result = {
                    success: false,
                    message: 'Task execution failed'
                };
            }
            
            this.updatePlanProgress(plan);
            this.savePlans();
            
            this.onTaskUpdatedEmitter.fire({ plan, task: nextTask });
            
            // Continue with next task if current succeeded
            if (success && plan.status === 'active') {
                setTimeout(() => this.executeNextTask(plan), 1000);
            }
            
        } catch (error) {
            nextTask.status = 'failed';
            nextTask.result = {
                success: false,
                message: `Task execution error: ${error}`
            };
            
            this.onTaskUpdatedEmitter.fire({ plan, task: nextTask });
            
            // Ask user if they want to continue despite the error
            const continueExecution = await vscode.window.showErrorMessage(
                `Task "${nextTask.title}" failed. Continue with remaining tasks?`,
                'Continue',
                'Pause Plan'
            );
            
            if (continueExecution === 'Continue') {
                setTimeout(() => this.executeNextTask(plan), 1000);
            } else {
                await this.pausePlan(plan.id);
            }
        }
    }

    /**
     * Find the next task that can be executed (dependencies satisfied)
     */
    private findNextExecutableTask(plan: TaskPlan): Task | null {
        for (const task of plan.tasks) {
            if (task.status === 'pending' && this.areTaskDependenciesSatisfied(task, plan)) {
                return task;
            }
        }
        return null;
    }

    /**
     * Check if task dependencies are satisfied
     */
    private areTaskDependenciesSatisfied(task: Task, plan: TaskPlan): boolean {
        return task.dependencies.every(depId => {
            const depTask = plan.tasks.find(t => t.id === depId);
            return depTask && depTask.status === 'completed';
        });
    }

    /**
     * Execute a specific task
     */
    private async executeTask(plan: TaskPlan, task: Task): Promise<boolean> {
        // This is where the actual task execution logic would go
        // For now, it's a placeholder that simulates task execution
        
        vscode.window.showInformationMessage(`Executing: ${task.title}`);
        
        // Simulate progress updates
        for (let progress = 0; progress <= 100; progress += 20) {
            task.progress = progress;
            this.onTaskUpdatedEmitter.fire({ plan, task });
            await this.delay(500); // Simulate work being done
        }
        
        // In a real implementation, this would:
        // 1. Perform the actual code operations
        // 2. Request approvals if needed
        // 3. Handle errors and rollbacks
        // 4. Update file system
        
        return true; // Simulate successful execution
    }

    /**
     * Show task execution UI
     */
    private async showTaskExecutionUI(plan: TaskPlan, task: Task): Promise<void> {
        const panel = vscode.window.createWebviewPanel(
            'taskExecution',
            `Executing: ${task.title}`,
            vscode.ViewColumn.Two,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        panel.webview.html = this.generateTaskExecutionHTML(plan, task);
        
        // Handle messages from webview
        panel.webview.onDidReceiveMessage(async (message) => {
            switch (message.command) {
                case 'pauseTask':
                    await this.pausePlan(plan.id);
                    break;
                case 'skipTask':
                    task.status = 'completed';
                    task.progress = 100;
                    task.result = { success: true, message: 'Task skipped by user' };
                    break;
            }
        });
    }

    /**
     * Generate HTML for task execution UI
     */
    private generateTaskExecutionHTML(plan: TaskPlan, task: Task): string {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Task Execution</title>
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        padding: 20px;
                        color: var(--vscode-foreground);
                        background-color: var(--vscode-editor-background);
                    }
                    .task-container {
                        max-width: 800px;
                        margin: 0 auto;
                    }
                    .task-header {
                        background: var(--vscode-editor-inactiveSelectionBackground);
                        padding: 15px;
                        border-radius: 5px;
                        margin-bottom: 20px;
                    }
                    .progress-bar {
                        width: 100%;
                        height: 20px;
                        background: var(--vscode-progressBar-background);
                        border-radius: 10px;
                        overflow: hidden;
                        margin: 10px 0;
                    }
                    .progress-fill {
                        height: 100%;
                        background: var(--vscode-progressBar-foreground);
                        transition: width 0.3s ease;
                        width: ${task.progress}%;
                    }
                    .controls {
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
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                    }
                    .btn-danger {
                        background: var(--vscode-inputValidation-errorBackground);
                        color: var(--vscode-inputValidation-errorForeground);
                    }
                </style>
            </head>
            <body>
                <div class="task-container">
                    <div class="task-header">
                        <h2>${task.title}</h2>
                        <p>${task.description}</p>
                        <p><strong>Plan:</strong> ${plan.title}</p>
                        <p><strong>Status:</strong> ${task.status.toUpperCase()}</p>
                        <p><strong>Priority:</strong> ${task.priority.toUpperCase()}</p>
                    </div>
                    
                    <div class="progress-container">
                        <h3>Progress</h3>
                        <div class="progress-bar">
                            <div class="progress-fill"></div>
                        </div>
                        <p>${task.progress}% Complete</p>
                    </div>
                    
                    <div class="controls">
                        <button class="btn" onclick="pauseTask()">Pause Plan</button>
                        <button class="btn btn-danger" onclick="skipTask()">Skip Task</button>
                    </div>
                </div>
                
                <script>
                    const vscode = acquireVsCodeApi();
                    
                    function pauseTask() {
                        vscode.postMessage({ command: 'pauseTask' });
                    }
                    
                    function skipTask() {
                        if (confirm('Are you sure you want to skip this task?')) {
                            vscode.postMessage({ command: 'skipTask' });
                        }
                    }
                    
                    // Update progress bar periodically
                    setInterval(() => {
                        const progressFill = document.querySelector('.progress-fill');
                        progressFill.style.width = '${task.progress}%';
                    }, 1000);
                </script>
            </body>
            </html>
        `;
    }

    /**
     * Pause plan execution
     */
    async pausePlan(planId: string): Promise<boolean> {
        const plan = this.plans.get(planId);
        if (!plan) {
            return false;
        }

        plan.status = 'paused';
        plan.updatedAt = new Date();
        
        // Pause current task if any
        if (plan.currentTaskId) {
            const currentTask = plan.tasks.find(t => t.id === plan.currentTaskId);
            if (currentTask && currentTask.status === 'in-progress') {
                currentTask.status = 'paused';
            }
        }

        if (this.activePlan?.id === planId) {
            this.activePlan = null;
            vscode.commands.executeCommand('setContext', 'cursor-agent.hasActivePlan', false);
        }

        this.savePlans();
        this.onPlanUpdatedEmitter.fire(plan);
        
        vscode.window.showInformationMessage(`Plan "${plan.title}" paused`);
        
        return true;
    }

    /**
     * Resume plan execution
     */
    async resumePlan(planId: string): Promise<boolean> {
        const plan = this.plans.get(planId);
        if (!plan || plan.status !== 'paused') {
            return false;
        }

        return this.startPlan(planId);
    }

    /**
     * Complete a plan
     */
    private async completePlan(plan: TaskPlan): Promise<void> {
        plan.status = 'completed';
        plan.updatedAt = new Date();
        plan.actualTotalTime = plan.tasks.reduce((total, task) => total + (task.actualTime || 0), 0);
        plan.progress = 100;

        if (this.activePlan?.id === plan.id) {
            this.activePlan = null;
            vscode.commands.executeCommand('setContext', 'cursor-agent.hasActivePlan', false);
        }

        this.savePlans();
        this.onPlanCompletedEmitter.fire(plan);
        
        vscode.window.showInformationMessage(`Plan "${plan.title}" completed successfully!`);
    }

    /**
     * Update plan progress based on task completion
     */
    private updatePlanProgress(plan: TaskPlan): void {
        const completedTasks = plan.tasks.filter(t => t.status === 'completed').length;
        plan.progress = Math.floor((completedTasks / plan.tasks.length) * 100);
    }

    /**
     * Get all plans
     */
    getPlans(): TaskPlan[] {
        return Array.from(this.plans.values());
    }

    /**
     * Get active plan
     */
    getActivePlan(): TaskPlan | null {
        return this.activePlan;
    }

    /**
     * Extract title from user request
     */
    private extractTitleFromRequest(request: string): string {
        // Simple title extraction - first 50 characters
        const title = request.substring(0, 50);
        return title.length < request.length ? title + '...' : title;
    }

    /**
     * Confirm plan switch
     */
    private async confirmPlanSwitch(): Promise<boolean> {
        const choice = await vscode.window.showWarningMessage(
            'Another plan is currently active. Switch to the new plan?',
            { modal: true },
            'Switch',
            'Cancel'
        );
        
        return choice === 'Switch';
    }

    /**
     * Generate unique ID
     */
    private generateId(): string {
        return `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Delay utility
     */
    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Load plans from storage
     */
    private loadPlans(): void {
        try {
            const savedPlans = this.context.globalState.get<any[]>('taskPlans', []);
            savedPlans.forEach(planData => {
                const plan: TaskPlan = {
                    ...planData,
                    createdAt: new Date(planData.createdAt),
                    updatedAt: new Date(planData.updatedAt)
                };
                this.plans.set(plan.id, plan);
                
                if (plan.status === 'active') {
                    this.activePlan = plan;
                    vscode.commands.executeCommand('setContext', 'cursor-agent.hasActivePlan', true);
                }
            });
        } catch (error) {
            console.error('Failed to load task plans:', error);
        }
    }

    /**
     * Save plans to storage
     */
    private savePlans(): void {
        try {
            const plansArray = Array.from(this.plans.values());
            this.context.globalState.update('taskPlans', plansArray);
        } catch (error) {
            console.error('Failed to save task plans:', error);
        }
    }

    /**
     * Dispose of resources
     */
    dispose(): void {
        this.onPlanCreatedEmitter.dispose();
        this.onPlanUpdatedEmitter.dispose();
        this.onTaskUpdatedEmitter.dispose();
        this.onPlanCompletedEmitter.dispose();
    }
}
