import * as vscode from 'vscode';
import { EventEmitter } from 'events';

export type AgentMode = 'code' | 'explain' | 'refactor';

export interface ModeConfiguration {
    id: AgentMode;
    name: string;
    description: string;
    canModifyFiles: boolean;
    canExecuteCommands: boolean;
    canInstallPackages: boolean;
    requiresApproval: boolean;
    icon: string;
    color: string;
    capabilities: string[];
    restrictions: string[];
}

export interface ModeTransition {
    from: AgentMode;
    to: AgentMode;
    timestamp: Date;
    reason?: string;
    userInitiated: boolean;
}

export interface AgentModeStatus {
    currentMode: AgentMode;
    isTransitioning: boolean;
    lastTransition?: ModeTransition;
    uptime: number;
    operationCount: number;
}

/**
 * Manages agent operational modes and mode transitions
 * Inspired by Cursor's mode system with specialized capabilities
 */
export class AgentModeManager extends EventEmitter {
    private currentMode: AgentMode = 'explain';
    private isTransitioning: boolean = false;
    private modeHistory: ModeTransition[] = [];
    private modeStartTime: number = Date.now();
    private operationCount: number = 0;
    private readonly modeConfigurations: Map<AgentMode, ModeConfiguration> = new Map();

    constructor(private context: vscode.ExtensionContext) {
        super();
        this.initializeModeConfigurations();
        this.loadPersistedMode();
        this.setupModeIndicator();
    }

    /**
     * Initialize predefined mode configurations
     */
    private initializeModeConfigurations(): void {
        // Code Mode - Full editing capabilities
        this.modeConfigurations.set('code', {
            id: 'code',
            name: 'Code Mode',
            description: 'Full editing capabilities with file modification permissions',
            canModifyFiles: true,
            canExecuteCommands: true,
            canInstallPackages: true,
            requiresApproval: true,
            icon: '$(edit)',
            color: '#00ff00',
            capabilities: [
                'File creation and modification',
                'Terminal command execution',
                'Package installation',
                'Code refactoring',
                'Test execution',
                'Error recovery',
                'Build operations',
                'Git operations'
            ],
            restrictions: [
                'Requires user approval for destructive operations',
                'Cannot delete system files',
                'Cannot modify files outside workspace'
            ]
        });

        // Explain Mode - Read-only exploration
        this.modeConfigurations.set('explain', {
            id: 'explain',
            name: 'Explain Mode',
            description: 'Read-only exploration and code analysis functionality',
            canModifyFiles: false,
            canExecuteCommands: false,
            canInstallPackages: false,
            requiresApproval: false,
            icon: '$(info)',
            color: '#0080ff',
            capabilities: [
                'Code analysis and explanation',
                'Documentation generation',
                'Syntax highlighting',
                'Code pattern detection',
                'Architecture analysis',
                'Dependency visualization',
                'Performance insights',
                'Best practice recommendations'
            ],
            restrictions: [
                'Cannot modify any files',
                'Cannot execute terminal commands',
                'Cannot install packages',
                'Read-only file access only'
            ]
        });

        // Refactor Mode - Focused optimization
        this.modeConfigurations.set('refactor', {
            id: 'refactor',
            name: 'Refactor Mode',
            description: 'Focused on code improvement and optimization tasks',
            canModifyFiles: true,
            canExecuteCommands: true,
            canInstallPackages: false,
            requiresApproval: true,
            icon: '$(symbol-class)',
            color: '#ff8000',
            capabilities: [
                'Code refactoring and optimization',
                'Code smell detection',
                'Performance improvements',
                'Design pattern implementation',
                'Code organization',
                'Method extraction',
                'Variable renaming',
                'Dead code removal'
            ],
            restrictions: [
                'Cannot install new packages',
                'Limited to refactoring operations',
                'Requires approval for major changes',
                'Cannot modify configuration files'
            ]
        });
    }

    /**
     * Switch to a different agent mode
     */
    async switchMode(targetMode: AgentMode, reason?: string, userInitiated: boolean = true): Promise<boolean> {
        if (this.currentMode === targetMode) {
            vscode.window.showInformationMessage(`Already in ${this.getModeConfiguration(targetMode).name}`);
            return true;
        }

        if (this.isTransitioning) {
            vscode.window.showWarningMessage('Mode transition already in progress');
            return false;
        }

        this.isTransitioning = true;

        try {
            // Validate mode transition
            const canTransition = await this.validateModeTransition(this.currentMode, targetMode);
            if (!canTransition) {
                this.isTransitioning = false;
                return false;
            }

            // Request user confirmation if needed
            if (userInitiated && await this.requiresTransitionConfirmation(this.currentMode, targetMode)) {
                const confirmed = await this.requestTransitionConfirmation(this.currentMode, targetMode, reason);
                if (!confirmed) {
                    this.isTransitioning = false;
                    return false;
                }
            }

            // Perform mode transition
            const previousMode = this.currentMode;
            await this.performModeTransition(targetMode);

            // Record transition
            const transition: ModeTransition = {
                from: previousMode,
                to: targetMode,
                timestamp: new Date(),
                reason,
                userInitiated
            };

            this.modeHistory.push(transition);
            this.modeStartTime = Date.now();
            this.operationCount = 0;

            // Persist new mode
            await this.persistMode(targetMode);

            // Emit events
            this.emit('modeChanged', {
                previousMode,
                currentMode: targetMode,
                transition
            });

            // Update UI
            await this.updateModeIndicator();
            await this.updateContextFlags();

            this.isTransitioning = false;

            vscode.window.showInformationMessage(
                `Switched to ${this.getModeConfiguration(targetMode).name}`,
                'View Capabilities'
            ).then(action => {
                if (action === 'View Capabilities') {
                    this.showModeCapabilities(targetMode);
                }
            });

            return true;

        } catch (error) {
            this.isTransitioning = false;
            vscode.window.showErrorMessage(`Failed to switch mode: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    }

    /**
     * Get current mode configuration
     */
    getCurrentMode(): AgentMode {
        return this.currentMode;
    }

    /**
     * Get mode configuration by ID
     */
    getModeConfiguration(mode: AgentMode): ModeConfiguration {
        const config = this.modeConfigurations.get(mode);
        if (!config) {
            throw new Error(`Unknown mode: ${mode}`);
        }
        return config;
    }

    /**
     * Get all available modes
     */
    getAllModes(): ModeConfiguration[] {
        return Array.from(this.modeConfigurations.values());
    }

    /**
     * Get current mode status
     */
    getModeStatus(): AgentModeStatus {
        return {
            currentMode: this.currentMode,
            isTransitioning: this.isTransitioning,
            lastTransition: this.modeHistory[this.modeHistory.length - 1],
            uptime: Date.now() - this.modeStartTime,
            operationCount: this.operationCount
        };
    }

    /**
     * Check if current mode allows specific operation
     */
    canPerformOperation(operation: 'modifyFiles' | 'executeCommands' | 'installPackages'): boolean {
        const config = this.getModeConfiguration(this.currentMode);
        
        switch (operation) {
            case 'modifyFiles':
                return config.canModifyFiles;
            case 'executeCommands':
                return config.canExecuteCommands;
            case 'installPackages':
                return config.canInstallPackages;
            default:
                return false;
        }
    }

    /**
     * Increment operation counter
     */
    incrementOperationCount(): void {
        this.operationCount++;
        this.emit('operationPerformed', {
            mode: this.currentMode,
            count: this.operationCount
        });
    }

    /**
     * Get mode transition history
     */
    getModeHistory(): ModeTransition[] {
        return [...this.modeHistory];
    }

    /**
     * Show mode selection interface
     */
    async showModeSelector(): Promise<void> {
        const modes = this.getAllModes();
        const quickPickItems = modes.map(mode => ({
            label: `$(${mode.icon.replace('$(', '').replace(')', '')}) ${mode.name}`,
            description: mode.description,
            detail: `Capabilities: ${mode.capabilities.slice(0, 3).join(', ')}${mode.capabilities.length > 3 ? '...' : ''}`,
            mode: mode.id
        }));

        const selected = await vscode.window.showQuickPick(quickPickItems, {
            placeHolder: 'Select agent mode',
            ignoreFocusOut: true
        });

        if (selected) {
            await this.switchMode(selected.mode as AgentMode, 'User selection via mode selector');
        }
    }

    /**
     * Show capabilities for a specific mode
     */
    private async showModeCapabilities(mode: AgentMode): Promise<void> {
        const config = this.getModeConfiguration(mode);
        
        const capabilitiesText = config.capabilities.map(cap => `• ${cap}`).join('\n');
        const restrictionsText = config.restrictions.map(rest => `• ${rest}`).join('\n');
        
        const message = `**${config.name}**\n\n**Capabilities:**\n${capabilitiesText}\n\n**Restrictions:**\n${restrictionsText}`;
        
        vscode.window.showInformationMessage(message, { modal: false });
    }

    /**
     * Validate if mode transition is allowed
     */
    private async validateModeTransition(from: AgentMode, to: AgentMode): Promise<boolean> {
        // Check if there are any blocking operations
        if (this.hasActiveOperations()) {
            const proceed = await vscode.window.showWarningMessage(
                'There are active operations. Switching modes may interrupt them.',
                { modal: true },
                'Continue',
                'Cancel'
            );
            return proceed === 'Continue';
        }

        return true;
    }

    /**
     * Check if transition requires confirmation
     */
    private requiresTransitionConfirmation(from: AgentMode, to: AgentMode): boolean {
        const fromConfig = this.getModeConfiguration(from);
        const toConfig = this.getModeConfiguration(to);
        
        // Require confirmation when switching to more permissive mode
        if (!fromConfig.canModifyFiles && toConfig.canModifyFiles) {
            return true;
        }
        
        if (!fromConfig.canExecuteCommands && toConfig.canExecuteCommands) {
            return true;
        }
        
        return false;
    }

    /**
     * Request user confirmation for mode transition
     */
    private async requestTransitionConfirmation(from: AgentMode, to: AgentMode, reason?: string): Promise<boolean> {
        const fromConfig = this.getModeConfiguration(from);
        const toConfig = this.getModeConfiguration(to);
        
        const message = `Switch from ${fromConfig.name} to ${toConfig.name}?${reason ? `\n\nReason: ${reason}` : ''}`;
        
        const choice = await vscode.window.showWarningMessage(
            message,
            { modal: true },
            'Switch Mode',
            'Cancel'
        );
        
        return choice === 'Switch Mode';
    }

    /**
     * Perform the actual mode transition
     */
    private async performModeTransition(targetMode: AgentMode): Promise<void> {
        // Cleanup previous mode if needed
        await this.cleanupCurrentMode();
        
        // Set new mode
        this.currentMode = targetMode;
        
        // Initialize new mode
        await this.initializeMode(targetMode);
    }

    /**
     * Cleanup current mode
     */
    private async cleanupCurrentMode(): Promise<void> {
        // Cancel any pending operations that are mode-specific
        this.emit('modeCleanup', this.currentMode);
    }

    /**
     * Initialize new mode
     */
    private async initializeMode(mode: AgentMode): Promise<void> {
        this.emit('modeInitialized', mode);
    }

    /**
     * Check if there are active operations
     */
    private hasActiveOperations(): boolean {
        // This would check for active operations in other managers
        // For now, return false
        return false;
    }

    /**
     * Setup mode indicator in status bar
     */
    private setupModeIndicator(): void {
        this.updateModeIndicator();
    }

    /**
     * Update mode indicator in status bar
     */
    private async updateModeIndicator(): Promise<void> {
        const config = this.getModeConfiguration(this.currentMode);
        
        // Create or update status bar item
        const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        statusBarItem.text = `$(${config.icon.replace('$(', '').replace(')', '')}) ${config.name}`;
        statusBarItem.tooltip = `Agent Mode: ${config.description}`;
        statusBarItem.color = config.color;
        statusBarItem.command = 'cursor-agent.showModeSelector';
        statusBarItem.show();
        
        this.context.subscriptions.push(statusBarItem);
    }

    /**
     * Update VS Code context flags based on current mode
     */
    private async updateContextFlags(): Promise<void> {
        const config = this.getModeConfiguration(this.currentMode);
        
        await vscode.commands.executeCommand('setContext', 'cursor-agent.mode', this.currentMode);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canModifyFiles', config.canModifyFiles);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canExecuteCommands', config.canExecuteCommands);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canInstallPackages', config.canInstallPackages);
    }

    /**
     * Load persisted mode from storage
     */
    private loadPersistedMode(): void {
        const persistedMode = this.context.globalState.get<AgentMode>('cursor-agent.mode');
        if (persistedMode && this.modeConfigurations.has(persistedMode)) {
            this.currentMode = persistedMode;
        }
    }

    /**
     * Persist current mode to storage
     */
    private async persistMode(mode: AgentMode): Promise<void> {
        await this.context.globalState.update('cursor-agent.mode', mode);
    }

    /**
     * Dispose resources
     */
    dispose(): void {
        this.removeAllListeners();
    }
}
