import * as vscode from 'vscode';
import { TaskPlan, Task, TaskPlanningManager } from '../planning/taskPlanningManager';

export class PlanProgressProvider implements vscode.TreeDataProvider<PlanProgressItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<PlanProgressItem | undefined | null | void> = new vscode.EventEmitter<PlanProgressItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<PlanProgressItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private planningManager: TaskPlanningManager) {
        // Listen to plan updates
        this.planningManager.onPlanUpdated(() => {
            this.refresh();
        });
        
        this.planningManager.onTaskUpdated(() => {
            this.refresh();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: PlanProgressItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: PlanProgressItem): Thenable<PlanProgressItem[]> {
        if (!element) {
            // Root level - show active plan
            const activePlan = this.planningManager.getActivePlan();
            if (activePlan) {
                return Promise.resolve([new PlanProgressItem(
                    activePlan.title,
                    vscode.TreeItemCollapsibleState.Expanded,
                    'plan',
                    activePlan
                )]);
            } else {
                return Promise.resolve([new PlanProgressItem(
                    'No active plan',
                    vscode.TreeItemCollapsibleState.None,
                    'empty'
                )]);
            }
        } else if (element.type === 'plan' && element.plan) {
            // Show tasks for the plan
            return Promise.resolve(element.plan.tasks.map(task => 
                new PlanProgressItem(
                    `${this.getTaskStatusIcon(task)} ${task.title}`,
                    task.subtasks.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
                    'task',
                    element.plan,
                    task
                )
            ));
        } else if (element.type === 'task' && element.task && element.task.subtasks.length > 0) {
            // Show subtasks
            return Promise.resolve(element.task.subtasks.map(subtask =>
                new PlanProgressItem(
                    `${this.getTaskStatusIcon(subtask)} ${subtask.title}`,
                    vscode.TreeItemCollapsibleState.None,
                    'subtask',
                    element.plan,
                    subtask
                )
            ));
        }

        return Promise.resolve([]);
    }

    private getTaskStatusIcon(task: Task): string {
        switch (task.status) {
            case 'pending': return '⏳';
            case 'in-progress': return '🔄';
            case 'completed': return '✅';
            case 'failed': return '❌';
            case 'paused': return '⏸️';
            default: return '📝';
        }
    }
}

export class PlanProgressItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly type: 'plan' | 'task' | 'subtask' | 'empty',
        public readonly plan?: TaskPlan,
        public readonly task?: Task
    ) {
        super(label, collapsibleState);

        this.tooltip = this.getTooltip();
        this.description = this.getDescription();
        this.contextValue = type;

        if (type === 'task' || type === 'subtask') {
            this.command = {
                command: 'cursor-agent.showTaskDetails',
                title: 'Show Task Details',
                arguments: [this.plan, this.task]
            };
        }
    }

    private getTooltip(): string {
        if (this.type === 'plan' && this.plan) {
            return `Plan: ${this.plan.description}\nProgress: ${this.plan.progress}%\nStatus: ${this.plan.status}`;
        } else if ((this.type === 'task' || this.type === 'subtask') && this.task) {
            const task = this.task;
            let tooltip = `Task: ${task.description}\nStatus: ${task.status}\nProgress: ${task.progress}%`;
            
            if (task.estimatedTime) {
                tooltip += `\nEstimated: ${task.estimatedTime} min`;
            }
            
            if (task.actualTime) {
                tooltip += `\nActual: ${task.actualTime} min`;
            }
            
            if (task.startTime) {
                tooltip += `\nStarted: ${task.startTime.toLocaleTimeString()}`;
            }
            
            if (task.endTime) {
                tooltip += `\nCompleted: ${task.endTime.toLocaleTimeString()}`;
            }
            
            return tooltip;
        }
        
        return this.label;
    }

    private getDescription(): string {
        if (this.type === 'plan' && this.plan) {
            return `${this.plan.progress}% (${this.plan.status})`;
        } else if ((this.type === 'task' || this.type === 'subtask') && this.task) {
            const task = this.task;
            let desc = `${task.progress}%`;
            
            if (task.estimatedTime) {
                desc += ` • ${task.estimatedTime}min`;
            }
            
            if (task.priority !== 'medium') {
                desc += ` • ${task.priority}`;
            }
            
            return desc;
        }
        
        return '';
    }

    iconPath = this.getIconPath();

    private getIconPath(): vscode.ThemeIcon | undefined {
        switch (this.type) {
            case 'plan':
                return new vscode.ThemeIcon('project');
            case 'task':
                if (this.task) {
                    switch (this.task.status) {
                        case 'pending': return new vscode.ThemeIcon('circle-outline');
                        case 'in-progress': return new vscode.ThemeIcon('sync', new vscode.ThemeColor('charts.blue'));
                        case 'completed': return new vscode.ThemeIcon('check', new vscode.ThemeColor('charts.green'));
                        case 'failed': return new vscode.ThemeIcon('error', new vscode.ThemeColor('charts.red'));
                        case 'paused': return new vscode.ThemeIcon('debug-pause', new vscode.ThemeColor('charts.yellow'));
                    }
                }
                return new vscode.ThemeIcon('circle-outline');
            case 'subtask':
                return new vscode.ThemeIcon('circle-small-filled');
            default:
                return undefined;
        }
    }
}
