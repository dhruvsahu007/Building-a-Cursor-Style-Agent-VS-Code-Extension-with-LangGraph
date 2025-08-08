"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunningProcessesProvider = exports.TerminalHistoryProvider = void 0;
const vscode = require("vscode");
class TerminalHistoryProvider {
    constructor(terminalManager) {
        this.terminalManager = terminalManager;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.historyItems = [];
        // Listen for terminal command completions
        this.terminalManager.on('commandCompleted', (result) => {
            this.addHistoryItem(result, 'success');
        });
        this.terminalManager.on('commandFailed', (result) => {
            this.addHistoryItem(result, 'error');
        });
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        const item = new vscode.TreeItem(element.command, vscode.TreeItemCollapsibleState.None);
        // Set icon based on status
        switch (element.status) {
            case 'success':
                item.iconPath = new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
                break;
            case 'error':
                item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
                break;
            case 'timeout':
                item.iconPath = new vscode.ThemeIcon('clock', new vscode.ThemeColor('testing.iconQueued'));
                break;
            case 'cancelled':
                item.iconPath = new vscode.ThemeIcon('debug-stop', new vscode.ThemeColor('testing.iconSkipped'));
                break;
        }
        // Set tooltip with detailed information
        item.tooltip = new vscode.MarkdownString()
            .appendMarkdown(`**Command:** \`${element.command}\`\\n\\n`)
            .appendMarkdown(`**Status:** ${element.status}\\n\\n`)
            .appendMarkdown(`**Duration:** ${element.duration}ms\\n\\n`)
            .appendMarkdown(`**Working Directory:** ${element.workingDirectory}\\n\\n`)
            .appendMarkdown(`**Timestamp:** ${element.timestamp.toLocaleString()}\\n\\n`);
        if (element.result.output) {
            item.tooltip.appendMarkdown(`**Output:**\\n\`\`\`\\n${element.result.output.slice(0, 500)}${element.result.output.length > 500 ? '...' : ''}\\n\`\`\``);
        }
        // Set description with duration and status
        item.description = `${element.duration}ms • ${element.status}`;
        // Set context value for commands
        item.contextValue = 'terminalHistoryItem';
        // Command to show output details
        item.command = {
            command: 'cursor-agent.showTerminalOutput',
            title: 'Show Output',
            arguments: [element]
        };
        return item;
    }
    getChildren(element) {
        if (element) {
            return Promise.resolve([]);
        }
        // Return history items sorted by timestamp (newest first)
        return Promise.resolve(this.historyItems.slice().reverse());
    }
    addHistoryItem(result, status) {
        const historyItem = {
            id: result.commandId,
            command: result.command,
            result: result,
            timestamp: result.timestamp,
            workingDirectory: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '',
            duration: result.duration,
            status: status
        };
        this.historyItems.push(historyItem);
        // Keep only the last 100 items
        if (this.historyItems.length > 100) {
            this.historyItems = this.historyItems.slice(-100);
        }
        this.refresh();
    }
    getHistoryItems() {
        return [...this.historyItems];
    }
    clearHistory() {
        this.historyItems = [];
        this.refresh();
    }
}
exports.TerminalHistoryProvider = TerminalHistoryProvider;
class RunningProcessesProvider {
    constructor(terminalManager) {
        this.terminalManager = terminalManager;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        // Listen for process events
        this.terminalManager.on('processStarted', () => this.refresh());
        this.terminalManager.on('processStopped', () => this.refresh());
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        const item = new vscode.TreeItem(element.command, vscode.TreeItemCollapsibleState.None);
        // Set icon based on running status
        if (element.isRunning) {
            item.iconPath = new vscode.ThemeIcon('play-circle', new vscode.ThemeColor('terminal.ansiGreen'));
        }
        else {
            item.iconPath = new vscode.ThemeIcon('stop-circle', new vscode.ThemeColor('terminal.ansiRed'));
        }
        // Set description with runtime
        const runtime = Date.now() - element.startTime.getTime();
        const runtimeSeconds = Math.floor(runtime / 1000);
        item.description = element.isRunning ? `Running ${runtimeSeconds}s` : 'Stopped';
        // Set tooltip
        item.tooltip = new vscode.MarkdownString()
            .appendMarkdown(`**Command:** \`${element.command}\`\\n\\n`)
            .appendMarkdown(`**Status:** ${element.isRunning ? 'Running' : 'Stopped'}\\n\\n`)
            .appendMarkdown(`**Started:** ${element.startTime.toLocaleString()}\\n\\n`)
            .appendMarkdown(`**Process ID:** ${element.id}\\n\\n`);
        if (element.pid) {
            item.tooltip.appendMarkdown(`**PID:** ${element.pid}\\n\\n`);
        }
        // Set context value for commands
        item.contextValue = element.isRunning ? 'runningProcess' : 'stoppedProcess';
        return item;
    }
    getChildren(element) {
        if (element) {
            return Promise.resolve([]);
        }
        return Promise.resolve(this.terminalManager.getRunningProcesses());
    }
}
exports.RunningProcessesProvider = RunningProcessesProvider;
//# sourceMappingURL=terminalHistoryProvider.js.map