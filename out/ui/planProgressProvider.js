"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PlanProgressItem = exports.PlanProgressProvider = void 0;
const vscode = require("vscode");
class PlanProgressProvider {
    constructor(planningManager) {
        this.planningManager = planningManager;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        // Listen to plan updates
        this.planningManager.onPlanUpdated(() => {
            this.refresh();
        });
        this.planningManager.onTaskUpdated(() => {
            this.refresh();
        });
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        return element;
    }
    getChildren(element) {
        if (!element) {
            // Root level - show active plan
            const activePlan = this.planningManager.getActivePlan();
            if (activePlan) {
                return Promise.resolve([new PlanProgressItem(activePlan.title, vscode.TreeItemCollapsibleState.Expanded, 'plan', activePlan)]);
            }
            else {
                return Promise.resolve([new PlanProgressItem('No active plan', vscode.TreeItemCollapsibleState.None, 'empty')]);
            }
        }
        else if (element.type === 'plan' && element.plan) {
            // Show tasks for the plan
            return Promise.resolve(element.plan.tasks.map(task => new PlanProgressItem(`${this.getTaskStatusIcon(task)} ${task.title}`, task.subtasks.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None, 'task', element.plan, task)));
        }
        else if (element.type === 'task' && element.task && element.task.subtasks.length > 0) {
            // Show subtasks
            return Promise.resolve(element.task.subtasks.map(subtask => new PlanProgressItem(`${this.getTaskStatusIcon(subtask)} ${subtask.title}`, vscode.TreeItemCollapsibleState.None, 'subtask', element.plan, subtask)));
        }
        return Promise.resolve([]);
    }
    getTaskStatusIcon(task) {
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
exports.PlanProgressProvider = PlanProgressProvider;
class PlanProgressItem extends vscode.TreeItem {
    constructor(label, collapsibleState, type, plan, task) {
        super(label, collapsibleState);
        this.label = label;
        this.collapsibleState = collapsibleState;
        this.type = type;
        this.plan = plan;
        this.task = task;
        this.iconPath = this.getIconPath();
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
    getTooltip() {
        if (this.type === 'plan' && this.plan) {
            return `Plan: ${this.plan.description}\nProgress: ${this.plan.progress}%\nStatus: ${this.plan.status}`;
        }
        else if ((this.type === 'task' || this.type === 'subtask') && this.task) {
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
    getDescription() {
        if (this.type === 'plan' && this.plan) {
            return `${this.plan.progress}% (${this.plan.status})`;
        }
        else if ((this.type === 'task' || this.type === 'subtask') && this.task) {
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
    getIconPath() {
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
exports.PlanProgressItem = PlanProgressItem;
//# sourceMappingURL=planProgressProvider.js.map