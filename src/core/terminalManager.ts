import * as vscode from 'vscode';
import { EventEmitter } from 'events';

export interface TerminalCommand {
    id: string;
    command: string;
    workingDirectory?: string;
    environment?: { [key: string]: string };
    timeout?: number;
    timestamp: Date;
}

export interface TerminalResult {
    commandId: string;
    command: string;
    output: string;
    exitCode: number;
    error?: string;
    duration: number;
    timestamp: Date;
}

export interface ProcessInfo {
    id: string;
    command: string;
    pid?: number;
    startTime: Date;
    isRunning: boolean;
    terminal?: vscode.Terminal;
}

export class TerminalManager extends EventEmitter {
    private terminals: Map<string, vscode.Terminal> = new Map();
    private commandHistory: TerminalResult[] = [];
    private runningProcesses: Map<string, ProcessInfo> = new Map();
    private outputBuffers: Map<string, string> = new Map();
    private maxHistoryEntries: number;
    private defaultTimeout: number;

    constructor(private context: vscode.ExtensionContext) {
        super();
        this.maxHistoryEntries = vscode.workspace.getConfiguration('cursor-agent').get('maxTerminalHistory', 50);
        this.defaultTimeout = vscode.workspace.getConfiguration('cursor-agent').get('terminalTimeout', 30000);
        
        // Listen for terminal events
        vscode.window.onDidCloseTerminal(this.onTerminalClosed.bind(this));
        vscode.window.onDidOpenTerminal(this.onTerminalOpened.bind(this));
    }

    /**
     * Execute a command in a terminal and return the result
     */
    async runCommand(command: string, options?: {
        workingDirectory?: string;
        environment?: { [key: string]: string };
        timeout?: number;
        requireApproval?: boolean;
    }): Promise<TerminalResult> {
        const commandId = this.generateCommandId();
        const terminalCommand: TerminalCommand = {
            id: commandId,
            command,
            workingDirectory: options?.workingDirectory,
            environment: options?.environment,
            timeout: options?.timeout || this.defaultTimeout,
            timestamp: new Date()
        };

        console.log(`[TerminalManager] Executing command: ${command}`);
        
        try {
            // Request approval if required
            if (options?.requireApproval) {
                const approved = await this.requestCommandApproval(terminalCommand);
                if (!approved) {
                    throw new Error('Command execution not approved');
                }
            }

            const startTime = Date.now();
            const result = await this.executeCommand(terminalCommand);
            const duration = Date.now() - startTime;

            const terminalResult: TerminalResult = {
                commandId,
                command,
                output: result.output,
                exitCode: result.exitCode,
                error: result.error,
                duration,
                timestamp: new Date()
            };

            this.addToHistory(terminalResult);
            this.emit('commandCompleted', terminalResult);
            
            return terminalResult;
        } catch (error) {
            const terminalResult: TerminalResult = {
                commandId,
                command,
                output: '',
                exitCode: -1,
                error: error instanceof Error ? error.message : String(error),
                duration: 0,
                timestamp: new Date()
            };

            this.addToHistory(terminalResult);
            this.emit('commandFailed', terminalResult);
            
            throw error;
        }
    }

    /**
     * Execute a long-running command in the background
     */
    async startAsyncProcess(command: string, options?: {
        workingDirectory?: string;
        environment?: { [key: string]: string };
        terminalName?: string;
    }): Promise<ProcessInfo> {
        const processId = this.generateCommandId();
        const terminalName = options?.terminalName || `Cursor Agent - ${processId}`;
        
        // Create a new terminal
        const terminal = vscode.window.createTerminal({
            name: terminalName,
            cwd: options?.workingDirectory,
            env: options?.environment
        });

        const processInfo: ProcessInfo = {
            id: processId,
            command,
            startTime: new Date(),
            isRunning: true,
            terminal
        };

        this.runningProcesses.set(processId, processInfo);
        this.terminals.set(processId, terminal);

        // Execute the command
        terminal.sendText(command);
        terminal.show();

        console.log(`[TerminalManager] Started async process: ${command}`);
        this.emit('processStarted', processInfo);

        return processInfo;
    }

    /**
     * Read output from a running terminal
     */
    async readTerminalOutput(processId: string, options?: {
        timeout?: number;
        pattern?: RegExp;
    }): Promise<string> {
        const process = this.runningProcesses.get(processId);
        if (!process) {
            throw new Error(`Process ${processId} not found`);
        }

        // For now, return buffered output
        // In a real implementation, you would need to capture terminal output
        // This is a limitation of VS Code API - terminals don't provide direct output access
        return this.outputBuffers.get(processId) || '';
    }

    /**
     * Stop a running process
     */
    async stopProcess(processId: string): Promise<void> {
        const process = this.runningProcesses.get(processId);
        if (!process) {
            throw new Error(`Process ${processId} not found`);
        }

        if (process.terminal) {
            process.terminal.dispose();
        }

        process.isRunning = false;
        this.runningProcesses.delete(processId);
        this.terminals.delete(processId);

        console.log(`[TerminalManager] Stopped process: ${processId}`);
        this.emit('processStopped', process);
    }

    /**
     * Get command history
     */
    getCommandHistory(): TerminalResult[] {
        return [...this.commandHistory];
    }

    /**
     * Get running processes
     */
    getRunningProcesses(): ProcessInfo[] {
        return Array.from(this.runningProcesses.values());
    }

    /**
     * Clear command history
     */
    clearHistory(): void {
        this.commandHistory = [];
        this.emit('historyCleared');
    }

    /**
     * Check if a command is safe to execute
     */
    isCommandSafe(command: string): boolean {
        const dangerousCommands = [
            'rm -rf',
            'del /s',
            'format',
            'fdisk',
            'mkfs',
            'shutdown',
            'reboot',
            'halt'
        ];

        return !dangerousCommands.some(dangerous => 
            command.toLowerCase().includes(dangerous.toLowerCase())
        );
    }

    private async executeCommand(terminalCommand: TerminalCommand): Promise<{
        output: string;
        exitCode: number;
        error?: string;
    }> {
        return new Promise((resolve, reject) => {
            const { spawn } = require('child_process');
            const isWindows = process.platform === 'win32';
            
            // Parse command for shell execution
            const shell = isWindows ? 'cmd.exe' : '/bin/bash';
            const args = isWindows ? ['/c', terminalCommand.command] : ['-c', terminalCommand.command];
            
            const childProcess = spawn(shell, args, {
                cwd: terminalCommand.workingDirectory || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
                env: { ...process.env, ...terminalCommand.environment },
                stdio: 'pipe'
            });

            let output = '';
            let errorOutput = '';

            childProcess.stdout?.on('data', (data: Buffer) => {
                output += data.toString();
            });

            childProcess.stderr?.on('data', (data: Buffer) => {
                errorOutput += data.toString();
            });

            childProcess.on('close', (code: number) => {
                resolve({
                    output: output + errorOutput,
                    exitCode: code || 0,
                    error: code !== 0 ? errorOutput : undefined
                });
            });

            childProcess.on('error', (error: Error) => {
                reject(error);
            });

            // Set timeout
            setTimeout(() => {
                childProcess.kill();
                reject(new Error(`Command timed out after ${terminalCommand.timeout}ms`));
            }, terminalCommand.timeout);
        });
    }

    private async requestCommandApproval(command: TerminalCommand): Promise<boolean> {
        const isSafe = this.isCommandSafe(command.command);
        
        if (isSafe) {
            return true;
        }

        const result = await vscode.window.showWarningMessage(
            `Execute potentially dangerous command: "${command.command}"?`,
            { modal: true },
            'Execute',
            'Cancel'
        );

        return result === 'Execute';
    }

    private addToHistory(result: TerminalResult): void {
        this.commandHistory.unshift(result);
        
        // Keep only the max number of entries
        if (this.commandHistory.length > this.maxHistoryEntries) {
            this.commandHistory = this.commandHistory.slice(0, this.maxHistoryEntries);
        }

        this.emit('historyUpdated', result);
    }

    private generateCommandId(): string {
        return `cmd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    private onTerminalClosed(terminal: vscode.Terminal): void {
        // Find and cleanup associated process
        for (const [id, process] of this.runningProcesses.entries()) {
            if (process.terminal === terminal) {
                process.isRunning = false;
                this.runningProcesses.delete(id);
                this.emit('processStopped', process);
                break;
            }
        }
    }

    private onTerminalOpened(terminal: vscode.Terminal): void {
        console.log(`[TerminalManager] Terminal opened: ${terminal.name}`);
    }

    dispose(): void {
        // Cleanup all terminals and processes
        for (const terminal of this.terminals.values()) {
            terminal.dispose();
        }
        this.terminals.clear();
        this.runningProcesses.clear();
        this.removeAllListeners();
    }
}
