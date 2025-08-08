"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentModeManager = void 0;
const vscode = require("vscode");
const events_1 = require("events");
/**
 * Manages agent operational modes and mode transitions
 * Inspired by Cursor's mode system with specialized capabilities
 */
class AgentModeManager extends events_1.EventEmitter {
    constructor(context) {
        super();
        this.context = context;
        this.currentMode = 'explain';
        this.isTransitioning = false;
        this.modeHistory = [];
        this.modeStartTime = Date.now();
        this.operationCount = 0;
        this.modeConfigurations = new Map();
        this.initializeModeConfigurations();
        this.loadPersistedMode();
        this.setupModeIndicator();
    }
    /**
     * Initialize predefined mode configurations
     */
    initializeModeConfigurations() {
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
    async switchMode(targetMode, reason, userInitiated = true) {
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
            const transition = {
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
            vscode.window.showInformationMessage(`Switched to ${this.getModeConfiguration(targetMode).name}`, 'View Capabilities').then(action => {
                if (action === 'View Capabilities') {
                    this.showModeCapabilities(targetMode);
                }
            });
            return true;
        }
        catch (error) {
            this.isTransitioning = false;
            vscode.window.showErrorMessage(`Failed to switch mode: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    }
    /**
     * Get current mode configuration
     */
    getCurrentMode() {
        return this.currentMode;
    }
    /**
     * Get mode configuration by ID
     */
    getModeConfiguration(mode) {
        const config = this.modeConfigurations.get(mode);
        if (!config) {
            throw new Error(`Unknown mode: ${mode}`);
        }
        return config;
    }
    /**
     * Get all available modes
     */
    getAllModes() {
        return Array.from(this.modeConfigurations.values());
    }
    /**
     * Get current mode status
     */
    getModeStatus() {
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
    canPerformOperation(operation) {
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
    incrementOperationCount() {
        this.operationCount++;
        this.emit('operationPerformed', {
            mode: this.currentMode,
            count: this.operationCount
        });
    }
    /**
     * Get mode transition history
     */
    getModeHistory() {
        return [...this.modeHistory];
    }
    /**
     * Show mode selection interface
     */
    async showModeSelector() {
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
            await this.switchMode(selected.mode, 'User selection via mode selector');
        }
    }
    /**
     * Show capabilities for a specific mode
     */
    async showModeCapabilities(mode) {
        const config = this.getModeConfiguration(mode);
        const capabilitiesText = config.capabilities.map(cap => `• ${cap}`).join('\n');
        const restrictionsText = config.restrictions.map(rest => `• ${rest}`).join('\n');
        const message = `**${config.name}**\n\n**Capabilities:**\n${capabilitiesText}\n\n**Restrictions:**\n${restrictionsText}`;
        vscode.window.showInformationMessage(message, { modal: false });
    }
    /**
     * Validate if mode transition is allowed
     */
    async validateModeTransition(from, to) {
        // Check if there are any blocking operations
        if (this.hasActiveOperations()) {
            const proceed = await vscode.window.showWarningMessage('There are active operations. Switching modes may interrupt them.', { modal: true }, 'Continue', 'Cancel');
            return proceed === 'Continue';
        }
        return true;
    }
    /**
     * Check if transition requires confirmation
     */
    requiresTransitionConfirmation(from, to) {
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
    async requestTransitionConfirmation(from, to, reason) {
        const fromConfig = this.getModeConfiguration(from);
        const toConfig = this.getModeConfiguration(to);
        const message = `Switch from ${fromConfig.name} to ${toConfig.name}?${reason ? `\n\nReason: ${reason}` : ''}`;
        const choice = await vscode.window.showWarningMessage(message, { modal: true }, 'Switch Mode', 'Cancel');
        return choice === 'Switch Mode';
    }
    /**
     * Perform the actual mode transition
     */
    async performModeTransition(targetMode) {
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
    async cleanupCurrentMode() {
        // Cancel any pending operations that are mode-specific
        this.emit('modeCleanup', this.currentMode);
    }
    /**
     * Initialize new mode
     */
    async initializeMode(mode) {
        this.emit('modeInitialized', mode);
    }
    /**
     * Check if there are active operations
     */
    hasActiveOperations() {
        // This would check for active operations in other managers
        // For now, return false
        return false;
    }
    /**
     * Setup mode indicator in status bar
     */
    setupModeIndicator() {
        this.updateModeIndicator();
    }
    /**
     * Update mode indicator in status bar
     */
    async updateModeIndicator() {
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
    async updateContextFlags() {
        const config = this.getModeConfiguration(this.currentMode);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.mode', this.currentMode);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canModifyFiles', config.canModifyFiles);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canExecuteCommands', config.canExecuteCommands);
        await vscode.commands.executeCommand('setContext', 'cursor-agent.canInstallPackages', config.canInstallPackages);
    }
    /**
     * Load persisted mode from storage
     */
    loadPersistedMode() {
        const persistedMode = this.context.globalState.get('cursor-agent.mode');
        if (persistedMode && this.modeConfigurations.has(persistedMode)) {
            this.currentMode = persistedMode;
        }
    }
    /**
     * Persist current mode to storage
     */
    async persistMode(mode) {
        await this.context.globalState.update('cursor-agent.mode', mode);
    }
    /**
     * Dispose resources
     */
    dispose() {
        this.removeAllListeners();
    }
}
exports.AgentModeManager = AgentModeManager;
//# sourceMappingURL=agentModeManager.js.map