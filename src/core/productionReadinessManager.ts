import * as vscode from 'vscode';
import { EventEmitter } from 'events';

export interface LoadingState {
    id: string;
    operation: string;
    message: string;
    progress?: number;
    cancellable: boolean;
    startTime: Date;
}

export interface ErrorContext {
    operation: string;
    timestamp: Date;
    userFriendlyMessage: string;
    technicalDetails: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    recoverable: boolean;
    suggestions: string[];
    mode?: string;
}

export interface UserNotification {
    id: string;
    type: 'info' | 'warning' | 'error' | 'success';
    title: string;
    message: string;
    actions?: { label: string; action: () => void }[];
    persistent?: boolean;
    timestamp: Date;
}

export interface PerformanceOptimization {
    name: string;
    description: string;
    enabled: boolean;
    impact: 'low' | 'medium' | 'high';
    category: 'memory' | 'cpu' | 'network' | 'io';
}

/**
 * Production-ready error handling, UX polish, and performance optimization
 */
export class ProductionReadinessManager extends EventEmitter {
    private activeLoadingStates: Map<string, LoadingState> = new Map();
    private errorHistory: ErrorContext[] = [];
    private notifications: UserNotification[] = [];
    private performanceOptimizations: PerformanceOptimization[] = [];
    private resourceMonitor: NodeJS.Timeout | null = null;
    private readonly maxErrorHistory = 100;
    private readonly maxNotifications = 50;

    constructor(private context: vscode.ExtensionContext) {
        super();
        this.initializePerformanceOptimizations();
        this.setupResourceMonitoring();
        this.setupGracefulShutdown();
    }

    /**
     * Show loading state with progress indicator
     */
    async showLoadingState<T>(
        operation: string,
        message: string,
        task: (progress: vscode.Progress<{ message?: string; increment?: number }>) => Promise<T>,
        cancellable: boolean = false
    ): Promise<T> {
        const loadingId = this.generateId();
        
        const loadingState: LoadingState = {
            id: loadingId,
            operation,
            message,
            cancellable,
            startTime: new Date()
        };

        this.activeLoadingStates.set(loadingId, loadingState);
        this.emit('loadingStarted', loadingState);

        try {
            const result = await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: operation,
                cancellable
            }, async (progress, token) => {
                progress.report({ message });

                // Setup cancellation handling
                if (cancellable) {
                    token.onCancellationRequested(() => {
                        this.handleLoadingCancellation(loadingId);
                    });
                }

                return await task(progress);
            });

            this.activeLoadingStates.delete(loadingId);
            this.emit('loadingCompleted', loadingState);
            
            return result;

        } catch (error) {
            this.activeLoadingStates.delete(loadingId);
            this.emit('loadingFailed', loadingState, error);
            
            throw error;
        }
    }

    /**
     * Handle errors with user-friendly messages and recovery options
     */
    async handleError(
        error: Error | string,
        operation: string,
        severity: 'low' | 'medium' | 'high' | 'critical' = 'medium',
        mode?: string
    ): Promise<void> {
        const errorMessage = error instanceof Error ? error.message : error;
        const technicalDetails = error instanceof Error ? (error.stack || error.message) : error;
        
        // Create error context
        const errorContext: ErrorContext = {
            operation,
            timestamp: new Date(),
            userFriendlyMessage: this.createUserFriendlyMessage(errorMessage, operation),
            technicalDetails,
            severity,
            recoverable: this.isRecoverable(error, operation),
            suggestions: this.generateErrorSuggestions(errorMessage, operation),
            mode
        };

        // Add to error history
        this.errorHistory.unshift(errorContext);
        if (this.errorHistory.length > this.maxErrorHistory) {
            this.errorHistory = this.errorHistory.slice(0, this.maxErrorHistory);
        }

        this.emit('errorHandled', errorContext);

        // Show appropriate user notification
        await this.showErrorNotification(errorContext);

        // Log for debugging if enabled
        this.logError(errorContext);

        // Attempt automatic recovery if possible
        if (errorContext.recoverable && severity !== 'critical') {
            await this.attemptAutoRecovery(errorContext);
        }
    }

    /**
     * Show user notification with consistent styling
     */
    async showNotification(
        type: 'info' | 'warning' | 'error' | 'success',
        title: string,
        message: string,
        actions?: { label: string; action: () => void }[],
        persistent: boolean = false
    ): Promise<void> {
        const notification: UserNotification = {
            id: this.generateId(),
            type,
            title,
            message,
            actions,
            persistent,
            timestamp: new Date()
        };

        this.notifications.unshift(notification);
        if (this.notifications.length > this.maxNotifications) {
            this.notifications = this.notifications.slice(0, this.maxNotifications);
        }

        this.emit('notificationShown', notification);

        // Show VS Code notification
        await this.displayVSCodeNotification(notification);
    }

    /**
     * Perform graceful degradation for feature failures
     */
    async gracefulDegradation(
        feature: string,
        fallbackAction: () => Promise<void>,
        userMessage?: string
    ): Promise<void> {
        try {
            await fallbackAction();
            
            if (userMessage) {
                await this.showNotification(
                    'warning',
                    'Feature Degradation',
                    userMessage,
                    undefined,
                    false
                );
            }

            this.emit('gracefulDegradation', { feature, message: userMessage });

        } catch (fallbackError) {
            await this.handleError(
                fallbackError,
                `Fallback for ${feature}`,
                'high'
            );
        }
    }

    /**
     * Optimize performance based on current conditions
     */
    async optimizePerformance(): Promise<void> {
        const enabledOptimizations = this.performanceOptimizations.filter(opt => opt.enabled);
        
        for (const optimization of enabledOptimizations) {
            try {
                await this.applyPerformanceOptimization(optimization);
                this.emit('performanceOptimized', optimization);
            } catch (error) {
                console.warn(`[ProductionReadiness] Failed to apply optimization ${optimization.name}:`, error);
            }
        }
    }

    /**
     * Monitor resource usage and trigger optimizations
     */
    startResourceMonitoring(): void {
        if (this.resourceMonitor) {
            return;
        }

        this.resourceMonitor = setInterval(async () => {
            const usage = await this.getResourceUsage();
            
            // Trigger optimizations if usage is high
            if (usage.memory > 80 || usage.cpu > 80) {
                await this.optimizePerformance();
                this.emit('highResourceUsage', usage);
            }
            
            this.emit('resourceUsageChecked', usage);
        }, 30000); // Check every 30 seconds
    }

    /**
     * Stop resource monitoring
     */
    stopResourceMonitoring(): void {
        if (this.resourceMonitor) {
            clearInterval(this.resourceMonitor);
            this.resourceMonitor = null;
        }
    }

    /**
     * Get current resource usage
     */
    async getResourceUsage(): Promise<{ memory: number; cpu: number }> {
        try {
            const memUsage = process.memoryUsage();
            const totalMemory = memUsage.heapUsed + memUsage.external;
            const memoryPercent = (totalMemory / (1024 * 1024 * 1024)) * 100; // Convert to GB percentage

            // CPU usage is harder to measure in Node.js, using a simplified approach
            const cpuPercent = Math.min(this.activeLoadingStates.size * 10, 100);

            return {
                memory: Math.min(memoryPercent, 100),
                cpu: cpuPercent
            };
        } catch (error) {
            return { memory: 0, cpu: 0 };
        }
    }

    /**
     * Enable or disable performance optimization
     */
    setOptimizationEnabled(name: string, enabled: boolean): void {
        const optimization = this.performanceOptimizations.find(opt => opt.name === name);
        if (optimization) {
            optimization.enabled = enabled;
            this.emit('optimizationToggled', optimization);
        }
    }

    /**
     * Get error history
     */
    getErrorHistory(): ErrorContext[] {
        return [...this.errorHistory];
    }

    /**
     * Get notification history
     */
    getNotificationHistory(): UserNotification[] {
        return [...this.notifications];
    }

    /**
     * Clear error history
     */
    clearErrorHistory(): void {
        this.errorHistory = [];
        this.emit('errorHistoryCleared');
    }

    /**
     * Get active loading states
     */
    getActiveLoadingStates(): LoadingState[] {
        return Array.from(this.activeLoadingStates.values());
    }

    /**
     * Initialize performance optimizations
     */
    private initializePerformanceOptimizations(): void {
        this.performanceOptimizations = [
            {
                name: 'lazy-loading',
                description: 'Load components only when needed',
                enabled: true,
                impact: 'high',
                category: 'memory'
            },
            {
                name: 'cache-cleanup',
                description: 'Periodically clean up unused cache entries',
                enabled: true,
                impact: 'medium',
                category: 'memory'
            },
            {
                name: 'debounce-inputs',
                description: 'Debounce user inputs to reduce processing',
                enabled: true,
                impact: 'medium',
                category: 'cpu'
            },
            {
                name: 'batch-operations',
                description: 'Batch multiple operations for efficiency',
                enabled: true,
                impact: 'high',
                category: 'io'
            },
            {
                name: 'compression',
                description: 'Compress data transfers',
                enabled: false,
                impact: 'low',
                category: 'network'
            }
        ];
    }

    /**
     * Apply specific performance optimization
     */
    private async applyPerformanceOptimization(optimization: PerformanceOptimization): Promise<void> {
        switch (optimization.name) {
            case 'cache-cleanup':
                await this.cleanupCaches();
                break;
            case 'lazy-loading':
                // Already implemented in component initialization
                break;
            case 'debounce-inputs':
                // Applied to input handlers
                break;
            case 'batch-operations':
                // Applied to bulk operations
                break;
            case 'compression':
                // Would be applied to data transfers
                break;
        }
    }

    /**
     * Clean up various caches
     */
    private async cleanupCaches(): Promise<void> {
        // Clean up old loading states
        const now = Date.now();
        const oldStates = Array.from(this.activeLoadingStates.entries())
            .filter(([, state]) => now - state.startTime.getTime() > 300000); // 5 minutes

        oldStates.forEach(([id]) => {
            this.activeLoadingStates.delete(id);
        });

        // Clean up old notifications
        const oldNotifications = this.notifications
            .filter(notif => !notif.persistent && now - notif.timestamp.getTime() > 600000); // 10 minutes

        oldNotifications.forEach(notif => {
            const index = this.notifications.indexOf(notif);
            if (index > -1) {
                this.notifications.splice(index, 1);
            }
        });
    }

    /**
     * Setup resource monitoring
     */
    private setupResourceMonitoring(): void {
        // Start monitoring after a delay to avoid startup interference
        setTimeout(() => {
            this.startResourceMonitoring();
        }, 10000); // 10 seconds
    }

    /**
     * Setup graceful shutdown
     */
    private setupGracefulShutdown(): void {
        const cleanup = () => {
            this.stopResourceMonitoring();
            this.emit('shutdown');
        };

        // Handle extension deactivation
        this.context.subscriptions.push({
            dispose: cleanup
        });
    }

    /**
     * Create user-friendly error message
     */
    private createUserFriendlyMessage(technicalError: string, operation: string): string {
        // Common error patterns and their user-friendly messages
        const errorPatterns = [
            { pattern: /ENOENT.*no such file/i, message: 'File or directory not found' },
            { pattern: /EACCES.*permission denied/i, message: 'Permission denied - check file permissions' },
            { pattern: /ENOTDIR/i, message: 'Expected a directory but found a file' },
            { pattern: /timeout/i, message: 'Operation timed out - please try again' },
            { pattern: /network.*error/i, message: 'Network connection error' },
            { pattern: /syntax.*error/i, message: 'Code syntax error detected' },
            { pattern: /module.*not.*found/i, message: 'Required module or package not found' },
            { pattern: /spawn.*ENOENT/i, message: 'Required program or command not found' }
        ];

        for (const { pattern, message } of errorPatterns) {
            if (pattern.test(technicalError)) {
                return `${message} while ${operation.toLowerCase()}`;
            }
        }

        // Default message
        return `An error occurred while ${operation.toLowerCase()}`;
    }

    /**
     * Check if error is recoverable
     */
    private isRecoverable(error: Error | string, operation: string): boolean {
        const errorMessage = error instanceof Error ? error.message : error;
        
        // Unrecoverable errors
        const unrecoverablePatterns = [
            /out of memory/i,
            /segmentation fault/i,
            /stack overflow/i,
            /fatal/i
        ];

        return !unrecoverablePatterns.some(pattern => pattern.test(errorMessage));
    }

    /**
     * Generate error suggestions
     */
    private generateErrorSuggestions(error: string, operation: string): string[] {
        const suggestions: string[] = [];

        if (/ENOENT.*no such file/i.test(error)) {
            suggestions.push('Check if the file path is correct');
            suggestions.push('Ensure the file exists in the expected location');
        } else if (/EACCES.*permission denied/i.test(error)) {
            suggestions.push('Check file permissions');
            suggestions.push('Run VS Code as administrator if necessary');
        } else if (/timeout/i.test(error)) {
            suggestions.push('Check your network connection');
            suggestions.push('Try increasing the timeout value');
            suggestions.push('Retry the operation');
        } else if (/module.*not.*found/i.test(error)) {
            suggestions.push('Install the required package');
            suggestions.push('Check your package.json dependencies');
            suggestions.push('Run npm install or yarn install');
        } else if (/spawn.*ENOENT/i.test(error)) {
            suggestions.push('Install the required program');
            suggestions.push('Add the program to your PATH');
            suggestions.push('Check if the command exists on your system');
        }

        // General suggestions
        if (suggestions.length === 0) {
            suggestions.push('Check the output panel for more details');
            suggestions.push('Try restarting VS Code');
            suggestions.push('Contact support if the issue persists');
        }

        return suggestions;
    }

    /**
     * Show error notification to user
     */
    private async showErrorNotification(errorContext: ErrorContext): Promise<void> {
        const actions: { label: string; action: () => void }[] = [
            {
                label: 'View Details',
                action: () => this.showErrorDetails(errorContext)
            }
        ];

        if (errorContext.recoverable) {
            actions.push({
                label: 'Try Again',
                action: () => this.emit('retryRequested', errorContext)
            });
        }

        if (errorContext.suggestions.length > 0) {
            actions.push({
                label: 'Show Suggestions',
                action: () => this.showErrorSuggestions(errorContext)
            });
        }

        const notificationType = errorContext.severity === 'critical' ? 'error' : 'warning';
        
        await this.showNotification(
            notificationType,
            'Operation Failed',
            errorContext.userFriendlyMessage,
            actions,
            errorContext.severity === 'critical'
        );
    }

    /**
     * Display VS Code notification
     */
    private async displayVSCodeNotification(notification: UserNotification): Promise<void> {
        const message = `${notification.title}: ${notification.message}`;
        const actionLabels = notification.actions?.map(a => a.label) || [];

        let selectedAction: string | undefined;

        switch (notification.type) {
            case 'info':
                selectedAction = await vscode.window.showInformationMessage(message, ...actionLabels);
                break;
            case 'warning':
                selectedAction = await vscode.window.showWarningMessage(message, ...actionLabels);
                break;
            case 'error':
                selectedAction = await vscode.window.showErrorMessage(message, ...actionLabels);
                break;
            case 'success':
                selectedAction = await vscode.window.showInformationMessage(message, ...actionLabels);
                break;
        }

        // Execute selected action
        if (selectedAction && notification.actions) {
            const action = notification.actions.find(a => a.label === selectedAction);
            if (action) {
                action.action();
            }
        }
    }

    /**
     * Show error details
     */
    private showErrorDetails(errorContext: ErrorContext): void {
        const content = `
**Operation:** ${errorContext.operation}
**Time:** ${errorContext.timestamp.toLocaleString()}
**Severity:** ${errorContext.severity}
**Recoverable:** ${errorContext.recoverable ? 'Yes' : 'No'}

**Error:**
${errorContext.userFriendlyMessage}

**Technical Details:**
${errorContext.technicalDetails}

**Suggestions:**
${errorContext.suggestions.map(s => `• ${s}`).join('\n')}
        `.trim();

        vscode.window.showInformationMessage(content, { modal: true });
    }

    /**
     * Show error suggestions
     */
    private showErrorSuggestions(errorContext: ErrorContext): void {
        const suggestions = errorContext.suggestions.join('\n• ');
        vscode.window.showInformationMessage(
            `Suggestions for resolving the error:\n\n• ${suggestions}`,
            { modal: false }
        );
    }

    /**
     * Attempt automatic recovery
     */
    private async attemptAutoRecovery(errorContext: ErrorContext): Promise<void> {
        this.emit('autoRecoveryAttempted', errorContext);
        
        // Add specific recovery logic based on error patterns
        // This would integrate with the ErrorRecoveryManager
    }

    /**
     * Handle loading cancellation
     */
    private handleLoadingCancellation(loadingId: string): void {
        const loadingState = this.activeLoadingStates.get(loadingId);
        if (loadingState) {
            this.activeLoadingStates.delete(loadingId);
            this.emit('loadingCancelled', loadingState);
        }
    }

    /**
     * Log error for debugging
     */
    private logError(errorContext: ErrorContext): void {
        const enableLogging = vscode.workspace.getConfiguration('cursor-agent').get('enableLogging', true);
        
        if (enableLogging) {
            console.error('[ProductionReadiness] Error:', {
                operation: errorContext.operation,
                severity: errorContext.severity,
                message: errorContext.userFriendlyMessage,
                technical: errorContext.technicalDetails,
                timestamp: errorContext.timestamp
            });
        }
    }

    /**
     * Generate unique ID
     */
    private generateId(): string {
        return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Dispose resources
     */
    dispose(): void {
        this.stopResourceMonitoring();
        this.removeAllListeners();
    }
}
