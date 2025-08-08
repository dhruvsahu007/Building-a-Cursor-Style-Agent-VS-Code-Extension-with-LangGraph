import * as vscode from 'vscode';
import { EventEmitter } from 'events';

export interface TaskCompletionMetric {
    taskId: string;
    taskType: string;
    startTime: Date;
    endTime?: Date;
    status: 'pending' | 'completed' | 'failed' | 'cancelled';
    duration?: number;
    mode: string;
    complexity: 'simple' | 'medium' | 'complex';
    userSatisfaction?: number; // 1-5 rating
    errorCount: number;
    retryCount: number;
}

export interface ApprovalMetric {
    requestId: string;
    requestType: string;
    timestamp: Date;
    approved: boolean;
    responseTime: number;
    mode: string;
    riskLevel: 'low' | 'medium' | 'high';
    description: string;
}

export interface CodeQualityMetric {
    filePath: string;
    timestamp: Date;
    mode: string;
    metrics: {
        complexity: number;
        maintainabilityIndex: number;
        testCoverage: number;
        codeSmells: number;
        duplicateLines: number;
        linesOfCode: number;
        technicalDebt: number; // minutes
    };
    quality: 'excellent' | 'good' | 'fair' | 'poor';
    improvements: string[];
}

export interface PerformanceMetric {
    operation: string;
    startTime: Date;
    endTime: Date;
    duration: number;
    mode: string;
    success: boolean;
    resourceUsage: {
        memory: number;
        cpu: number;
    };
    cacheHits?: number;
    cacheMisses?: number;
}

export interface UsageAnalytics {
    totalOperations: number;
    operationsByMode: { [mode: string]: number };
    operationsByType: { [type: string]: number };
    averageSessionDuration: number;
    totalSessionTime: number;
    errorRate: number;
    approvalRate: number;
    userSatisfactionAverage: number;
    topCommands: { command: string; count: number }[];
    timeByMode: { [mode: string]: number };
}

export interface EvaluationReport {
    period: string;
    generated: Date;
    summary: {
        totalTasks: number;
        completedTasks: number;
        failedTasks: number;
        completionRate: number;
        averageCompletionTime: number;
        averageApprovalTime: number;
        overallQualityScore: number;
        performanceScore: number;
        userSatisfactionScore: number;
    };
    taskMetrics: TaskCompletionMetric[];
    approvalMetrics: ApprovalMetric[];
    qualityMetrics: CodeQualityMetric[];
    performanceMetrics: PerformanceMetric[];
    analytics: UsageAnalytics;
    recommendations: string[];
}

/**
 * Comprehensive evaluation metrics system for tracking agent performance
 */
export class EvaluationMetricsManager extends EventEmitter {
    private taskMetrics: TaskCompletionMetric[] = [];
    private approvalMetrics: ApprovalMetric[] = [];
    private qualityMetrics: CodeQualityMetric[] = [];
    private performanceMetrics: PerformanceMetric[] = [];
    private sessionStartTime: Date = new Date();
    private activeOperations: Map<string, { operation: string; startTime: Date; mode: string }> = new Map();

    constructor(private context: vscode.ExtensionContext) {
        super();
        this.loadMetricsFromStorage();
        this.setupAutoSave();
    }

    /**
     * Start tracking a task
     */
    startTask(taskId: string, taskType: string, mode: string, complexity: 'simple' | 'medium' | 'complex' = 'medium'): void {
        const metric: TaskCompletionMetric = {
            taskId,
            taskType,
            startTime: new Date(),
            status: 'pending',
            mode,
            complexity,
            errorCount: 0,
            retryCount: 0
        };

        this.taskMetrics.push(metric);
        this.emit('taskStarted', metric);
    }

    /**
     * Complete a task
     */
    completeTask(taskId: string, success: boolean, userSatisfaction?: number): void {
        const metric = this.taskMetrics.find(m => m.taskId === taskId);
        if (!metric) {
            console.warn(`[EvaluationMetrics] Task not found: ${taskId}`);
            return;
        }

        metric.endTime = new Date();
        metric.status = success ? 'completed' : 'failed';
        metric.duration = metric.endTime.getTime() - metric.startTime.getTime();
        
        if (userSatisfaction !== undefined) {
            metric.userSatisfaction = userSatisfaction;
        }

        this.emit('taskCompleted', metric);
        this.saveMetricsToStorage();
    }

    /**
     * Record task error
     */
    recordTaskError(taskId: string): void {
        const metric = this.taskMetrics.find(m => m.taskId === taskId);
        if (metric) {
            metric.errorCount++;
            this.emit('taskError', metric);
        }
    }

    /**
     * Record task retry
     */
    recordTaskRetry(taskId: string): void {
        const metric = this.taskMetrics.find(m => m.taskId === taskId);
        if (metric) {
            metric.retryCount++;
            this.emit('taskRetry', metric);
        }
    }

    /**
     * Record approval request
     */
    recordApprovalRequest(
        requestId: string,
        requestType: string,
        mode: string,
        riskLevel: 'low' | 'medium' | 'high',
        description: string
    ): void {
        const metric: ApprovalMetric = {
            requestId,
            requestType,
            timestamp: new Date(),
            approved: false, // Will be updated when response received
            responseTime: 0,
            mode,
            riskLevel,
            description
        };

        this.approvalMetrics.push(metric);
        this.emit('approvalRequested', metric);
    }

    /**
     * Record approval response
     */
    recordApprovalResponse(requestId: string, approved: boolean): void {
        const metric = this.approvalMetrics.find(m => m.requestId === requestId);
        if (!metric) {
            console.warn(`[EvaluationMetrics] Approval request not found: ${requestId}`);
            return;
        }

        metric.approved = approved;
        metric.responseTime = Date.now() - metric.timestamp.getTime();

        this.emit('approvalResponded', metric);
        this.saveMetricsToStorage();
    }

    /**
     * Record code quality metrics
     */
    recordCodeQuality(
        filePath: string,
        mode: string,
        metrics: CodeQualityMetric['metrics'],
        improvements: string[] = []
    ): void {
        // Calculate overall quality score
        const quality = this.calculateQualityRating(metrics);

        const metric: CodeQualityMetric = {
            filePath,
            timestamp: new Date(),
            mode,
            metrics,
            quality,
            improvements
        };

        this.qualityMetrics.push(metric);
        this.emit('qualityMeasured', metric);
        this.saveMetricsToStorage();
    }

    /**
     * Start performance tracking
     */
    startPerformanceTracking(operationId: string, operation: string, mode: string): void {
        this.activeOperations.set(operationId, {
            operation,
            startTime: new Date(),
            mode
        });
    }

    /**
     * End performance tracking
     */
    endPerformanceTracking(
        operationId: string,
        success: boolean,
        resourceUsage?: { memory: number; cpu: number },
        cacheStats?: { hits: number; misses: number }
    ): void {
        const activeOp = this.activeOperations.get(operationId);
        if (!activeOp) {
            console.warn(`[EvaluationMetrics] Operation not found: ${operationId}`);
            return;
        }

        const endTime = new Date();
        const metric: PerformanceMetric = {
            operation: activeOp.operation,
            startTime: activeOp.startTime,
            endTime,
            duration: endTime.getTime() - activeOp.startTime.getTime(),
            mode: activeOp.mode,
            success,
            resourceUsage: resourceUsage || { memory: 0, cpu: 0 },
            cacheHits: cacheStats?.hits,
            cacheMisses: cacheStats?.misses
        };

        this.performanceMetrics.push(metric);
        this.activeOperations.delete(operationId);
        
        this.emit('performanceMeasured', metric);
        this.saveMetricsToStorage();
    }

    /**
     * Generate comprehensive evaluation report
     */
    generateReport(period: string = 'last-7-days'): EvaluationReport {
        const cutoffDate = this.getPeriodCutoff(period);
        
        // Filter metrics by period
        const taskMetrics = this.taskMetrics.filter(m => m.startTime >= cutoffDate);
        const approvalMetrics = this.approvalMetrics.filter(m => m.timestamp >= cutoffDate);
        const qualityMetrics = this.qualityMetrics.filter(m => m.timestamp >= cutoffDate);
        const performanceMetrics = this.performanceMetrics.filter(m => m.startTime >= cutoffDate);

        // Calculate summary statistics
        const summary = this.calculateSummaryStatistics(taskMetrics, approvalMetrics, qualityMetrics, performanceMetrics);
        
        // Generate analytics
        const analytics = this.calculateUsageAnalytics(taskMetrics, approvalMetrics, performanceMetrics);
        
        // Generate recommendations
        const recommendations = this.generateRecommendations(summary, analytics);

        return {
            period,
            generated: new Date(),
            summary,
            taskMetrics,
            approvalMetrics,
            qualityMetrics,
            performanceMetrics,
            analytics,
            recommendations
        };
    }

    /**
     * Get task completion rate
     */
    getTaskCompletionRate(period?: string): number {
        const cutoffDate = period ? this.getPeriodCutoff(period) : new Date(0);
        const relevantTasks = this.taskMetrics.filter(m => m.startTime >= cutoffDate);
        
        if (relevantTasks.length === 0) return 0;
        
        const completedTasks = relevantTasks.filter(m => m.status === 'completed').length;
        return (completedTasks / relevantTasks.length) * 100;
    }

    /**
     * Get approval rate
     */
    getApprovalRate(period?: string): number {
        const cutoffDate = period ? this.getPeriodCutoff(period) : new Date(0);
        const relevantApprovals = this.approvalMetrics.filter(m => m.timestamp >= cutoffDate);
        
        if (relevantApprovals.length === 0) return 0;
        
        const approvedRequests = relevantApprovals.filter(m => m.approved).length;
        return (approvedRequests / relevantApprovals.length) * 100;
    }

    /**
     * Get average response time
     */
    getAverageResponseTime(operation?: string): number {
        let metrics = this.performanceMetrics;
        
        if (operation) {
            metrics = metrics.filter(m => m.operation === operation);
        }
        
        if (metrics.length === 0) return 0;
        
        const totalDuration = metrics.reduce((sum, m) => sum + m.duration, 0);
        return totalDuration / metrics.length;
    }

    /**
     * Get mode usage statistics
     */
    getModeUsageStats(): { [mode: string]: number } {
        const modeStats: { [mode: string]: number } = {};
        
        this.taskMetrics.forEach(metric => {
            modeStats[metric.mode] = (modeStats[metric.mode] || 0) + 1;
        });
        
        return modeStats;
    }

    /**
     * Clear all metrics
     */
    clearMetrics(): void {
        this.taskMetrics = [];
        this.approvalMetrics = [];
        this.qualityMetrics = [];
        this.performanceMetrics = [];
        this.sessionStartTime = new Date();
        
        this.saveMetricsToStorage();
        this.emit('metricsCleared');
    }

    /**
     * Export metrics to JSON
     */
    exportMetrics(): string {
        const data = {
            taskMetrics: this.taskMetrics,
            approvalMetrics: this.approvalMetrics,
            qualityMetrics: this.qualityMetrics,
            performanceMetrics: this.performanceMetrics,
            sessionStartTime: this.sessionStartTime
        };
        
        return JSON.stringify(data, null, 2);
    }

    /**
     * Calculate quality rating from metrics
     */
    private calculateQualityRating(metrics: CodeQualityMetric['metrics']): 'excellent' | 'good' | 'fair' | 'poor' {
        let score = 0;
        
        // Maintainability Index (0-100)
        if (metrics.maintainabilityIndex >= 80) score += 2;
        else if (metrics.maintainabilityIndex >= 60) score += 1;
        
        // Test Coverage (0-100)
        if (metrics.testCoverage >= 80) score += 2;
        else if (metrics.testCoverage >= 60) score += 1;
        
        // Code Complexity (lower is better)
        if (metrics.complexity <= 5) score += 2;
        else if (metrics.complexity <= 10) score += 1;
        
        // Code Smells (lower is better)
        if (metrics.codeSmells === 0) score += 2;
        else if (metrics.codeSmells <= 3) score += 1;
        
        // Determine rating based on total score
        if (score >= 7) return 'excellent';
        if (score >= 5) return 'good';
        if (score >= 3) return 'fair';
        return 'poor';
    }

    /**
     * Get period cutoff date
     */
    private getPeriodCutoff(period: string): Date {
        const now = new Date();
        
        switch (period) {
            case 'last-hour':
                return new Date(now.getTime() - 60 * 60 * 1000);
            case 'last-day':
                return new Date(now.getTime() - 24 * 60 * 60 * 1000);
            case 'last-week':
            case 'last-7-days':
                return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            case 'last-month':
            case 'last-30-days':
                return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            default:
                return new Date(0); // Beginning of time
        }
    }

    /**
     * Calculate summary statistics
     */
    private calculateSummaryStatistics(
        taskMetrics: TaskCompletionMetric[],
        approvalMetrics: ApprovalMetric[],
        qualityMetrics: CodeQualityMetric[],
        performanceMetrics: PerformanceMetric[]
    ): EvaluationReport['summary'] {
        const totalTasks = taskMetrics.length;
        const completedTasks = taskMetrics.filter(m => m.status === 'completed').length;
        const failedTasks = taskMetrics.filter(m => m.status === 'failed').length;
        
        const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;
        
        const avgCompletionTime = this.calculateAverageCompletionTime(taskMetrics);
        const avgApprovalTime = this.calculateAverageApprovalTime(approvalMetrics);
        
        const qualityScore = this.calculateOverallQualityScore(qualityMetrics);
        const performanceScore = this.calculatePerformanceScore(performanceMetrics);
        const satisfactionScore = this.calculateSatisfactionScore(taskMetrics);

        return {
            totalTasks,
            completedTasks,
            failedTasks,
            completionRate,
            averageCompletionTime: avgCompletionTime,
            averageApprovalTime: avgApprovalTime,
            overallQualityScore: qualityScore,
            performanceScore,
            userSatisfactionScore: satisfactionScore
        };
    }

    /**
     * Calculate usage analytics
     */
    private calculateUsageAnalytics(
        taskMetrics: TaskCompletionMetric[],
        approvalMetrics: ApprovalMetric[],
        performanceMetrics: PerformanceMetric[]
    ): UsageAnalytics {
        const totalOperations = taskMetrics.length + approvalMetrics.length;
        
        // Operations by mode
        const operationsByMode: { [mode: string]: number } = {};
        [...taskMetrics, ...approvalMetrics].forEach(metric => {
            operationsByMode[metric.mode] = (operationsByMode[metric.mode] || 0) + 1;
        });

        // Operations by type
        const operationsByType: { [type: string]: number } = {};
        taskMetrics.forEach(metric => {
            operationsByType[metric.taskType] = (operationsByType[metric.taskType] || 0) + 1;
        });

        // Calculate other analytics
        const errorRate = this.calculateErrorRate(taskMetrics);
        const approvalRate = this.getApprovalRate();
        const userSatisfactionAverage = this.calculateSatisfactionScore(taskMetrics);

        return {
            totalOperations,
            operationsByMode,
            operationsByType,
            averageSessionDuration: Date.now() - this.sessionStartTime.getTime(),
            totalSessionTime: Date.now() - this.sessionStartTime.getTime(),
            errorRate,
            approvalRate,
            userSatisfactionAverage,
            topCommands: this.getTopCommands(taskMetrics),
            timeByMode: this.calculateTimeByMode(taskMetrics)
        };
    }

    /**
     * Generate recommendations based on metrics
     */
    private generateRecommendations(summary: EvaluationReport['summary'], analytics: UsageAnalytics): string[] {
        const recommendations: string[] = [];

        // Completion rate recommendations
        if (summary.completionRate < 80) {
            recommendations.push('Consider breaking down complex tasks into smaller, manageable subtasks');
        }

        // Approval time recommendations
        if (summary.averageApprovalTime > 30000) { // 30 seconds
            recommendations.push('Review approval workflows to reduce response times');
        }

        // Quality recommendations
        if (summary.overallQualityScore < 70) {
            recommendations.push('Focus on code quality improvements and automated testing');
        }

        // Performance recommendations
        if (summary.performanceScore < 70) {
            recommendations.push('Optimize performance-critical operations and implement caching');
        }

        // Mode usage recommendations
        const modeUsage = Object.entries(analytics.operationsByMode);
        if (modeUsage.length > 0) {
            const mostUsedMode = modeUsage.reduce((a, b) => a[1] > b[1] ? a : b)[0];
            recommendations.push(`Consider optimizing workflows for ${mostUsedMode} mode as it's most frequently used`);
        }

        return recommendations;
    }

    /**
     * Calculate average completion time
     */
    private calculateAverageCompletionTime(taskMetrics: TaskCompletionMetric[]): number {
        const completedTasks = taskMetrics.filter(m => m.status === 'completed' && m.duration);
        if (completedTasks.length === 0) return 0;

        const totalTime = completedTasks.reduce((sum, task) => sum + (task.duration || 0), 0);
        return totalTime / completedTasks.length;
    }

    /**
     * Calculate average approval time
     */
    private calculateAverageApprovalTime(approvalMetrics: ApprovalMetric[]): number {
        if (approvalMetrics.length === 0) return 0;

        const totalTime = approvalMetrics.reduce((sum, approval) => sum + approval.responseTime, 0);
        return totalTime / approvalMetrics.length;
    }

    /**
     * Calculate overall quality score
     */
    private calculateOverallQualityScore(qualityMetrics: CodeQualityMetric[]): number {
        if (qualityMetrics.length === 0) return 0;

        const scores = qualityMetrics.map(metric => {
            switch (metric.quality) {
                case 'excellent': return 100;
                case 'good': return 80;
                case 'fair': return 60;
                case 'poor': return 40;
                default: return 0;
            }
        });

        return scores.reduce((sum, score) => sum + score, 0) / scores.length;
    }

    /**
     * Calculate performance score
     */
    private calculatePerformanceScore(performanceMetrics: PerformanceMetric[]): number {
        if (performanceMetrics.length === 0) return 0;

        const successRate = performanceMetrics.filter(m => m.success).length / performanceMetrics.length;
        const avgDuration = performanceMetrics.reduce((sum, m) => sum + m.duration, 0) / performanceMetrics.length;
        
        // Score based on success rate and performance
        let score = successRate * 50; // 50% weight for success rate
        
        // 50% weight for performance (lower duration is better)
        if (avgDuration < 1000) score += 50; // < 1 second
        else if (avgDuration < 5000) score += 35; // < 5 seconds
        else if (avgDuration < 15000) score += 20; // < 15 seconds
        else score += 10; // > 15 seconds

        return score;
    }

    /**
     * Calculate satisfaction score
     */
    private calculateSatisfactionScore(taskMetrics: TaskCompletionMetric[]): number {
        const tasksWithSatisfaction = taskMetrics.filter(m => m.userSatisfaction !== undefined);
        if (tasksWithSatisfaction.length === 0) return 0;

        const totalSatisfaction = tasksWithSatisfaction.reduce((sum, task) => sum + (task.userSatisfaction || 0), 0);
        return (totalSatisfaction / tasksWithSatisfaction.length) * 20; // Convert to 0-100 scale
    }

    /**
     * Calculate error rate
     */
    private calculateErrorRate(taskMetrics: TaskCompletionMetric[]): number {
        if (taskMetrics.length === 0) return 0;

        const totalErrors = taskMetrics.reduce((sum, task) => sum + task.errorCount, 0);
        return (totalErrors / taskMetrics.length) * 100;
    }

    /**
     * Get top commands
     */
    private getTopCommands(taskMetrics: TaskCompletionMetric[]): { command: string; count: number }[] {
        const commandCounts: { [command: string]: number } = {};
        
        taskMetrics.forEach(metric => {
            commandCounts[metric.taskType] = (commandCounts[metric.taskType] || 0) + 1;
        });

        return Object.entries(commandCounts)
            .map(([command, count]) => ({ command, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 10);
    }

    /**
     * Calculate time by mode
     */
    private calculateTimeByMode(taskMetrics: TaskCompletionMetric[]): { [mode: string]: number } {
        const timeByMode: { [mode: string]: number } = {};
        
        taskMetrics.forEach(metric => {
            if (metric.duration) {
                timeByMode[metric.mode] = (timeByMode[metric.mode] || 0) + metric.duration;
            }
        });

        return timeByMode;
    }

    /**
     * Load metrics from storage
     */
    private loadMetricsFromStorage(): void {
        try {
            const stored = this.context.globalState.get<any>('cursor-agent.metrics');
            if (stored) {
                this.taskMetrics = stored.taskMetrics || [];
                this.approvalMetrics = stored.approvalMetrics || [];
                this.qualityMetrics = stored.qualityMetrics || [];
                this.performanceMetrics = stored.performanceMetrics || [];
                this.sessionStartTime = stored.sessionStartTime ? new Date(stored.sessionStartTime) : new Date();
            }
        } catch (error) {
            console.warn('[EvaluationMetrics] Failed to load metrics from storage:', error);
        }
    }

    /**
     * Save metrics to storage
     */
    private saveMetricsToStorage(): void {
        try {
            const data = {
                taskMetrics: this.taskMetrics,
                approvalMetrics: this.approvalMetrics,
                qualityMetrics: this.qualityMetrics,
                performanceMetrics: this.performanceMetrics,
                sessionStartTime: this.sessionStartTime
            };
            
            this.context.globalState.update('cursor-agent.metrics', data);
        } catch (error) {
            console.warn('[EvaluationMetrics] Failed to save metrics to storage:', error);
        }
    }

    /**
     * Setup auto-save mechanism
     */
    private setupAutoSave(): void {
        // Save metrics every 5 minutes
        setInterval(() => {
            this.saveMetricsToStorage();
        }, 5 * 60 * 1000);
    }

    /**
     * Dispose resources
     */
    dispose(): void {
        this.saveMetricsToStorage();
        this.removeAllListeners();
    }
}
