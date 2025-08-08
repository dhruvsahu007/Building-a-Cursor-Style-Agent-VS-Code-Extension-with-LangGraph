import * as vscode from 'vscode';
import { EvaluationMetricsManager, EvaluationReport } from '../core/evaluationMetricsManager';
import { AgentModeManager } from '../core/agentModeManager';
import { ProductionReadinessManager } from '../core/productionReadinessManager';

/**
 * Evaluation Dashboard providing comprehensive performance metrics and analytics
 */
export class EvaluationDashboard {
    private panel: vscode.WebviewPanel | undefined;
    private readonly extensionUri: vscode.Uri;

    constructor(
        private context: vscode.ExtensionContext,
        private metricsManager: EvaluationMetricsManager,
        private modeManager: AgentModeManager,
        private productionManager: ProductionReadinessManager
    ) {
        this.extensionUri = context.extensionUri;
    }

    /**
     * Show the evaluation dashboard
     */
    public show(): void {
        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.One);
            return;
        }

        this.panel = vscode.window.createWebviewPanel(
            'evaluationDashboard',
            'Agent Evaluation Dashboard',
            vscode.ViewColumn.One,
            {
                enableScripts: true,
                localResourceRoots: [this.extensionUri],
                retainContextWhenHidden: true
            }
        );

        this.panel.webview.html = this.generateDashboardHTML();

        // Handle messages from webview
        this.panel.webview.onDidReceiveMessage(
            async (message) => {
                await this.handleWebviewMessage(message);
            },
            undefined,
            this.context.subscriptions
        );

        // Handle panel disposal
        this.panel.onDidDispose(() => {
            this.panel = undefined;
        }, null, this.context.subscriptions);

        // Setup auto-refresh
        this.setupAutoRefresh();
    }

    /**
     * Update dashboard data
     */
    public updateDashboard(): void {
        if (this.panel) {
            this.panel.webview.postMessage({
                command: 'updateData',
                data: this.getDashboardData()
            });
        }
    }

    /**
     * Generate dashboard HTML
     */
    private generateDashboardHTML(): string {
        const data = this.getDashboardData();
        
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Agent Evaluation Dashboard</title>
    <style>
        ${this.getStyles()}
    </style>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
</head>
<body>
    <div class="dashboard-container">
        <!-- Header -->
        <header class="dashboard-header">
            <h1>🤖 Agent Evaluation Dashboard</h1>
            <div class="header-controls">
                <select id="timeRange">
                    <option value="last-hour">Last Hour</option>
                    <option value="last-day">Last Day</option>
                    <option value="last-week" selected>Last Week</option>
                    <option value="last-month">Last Month</option>
                </select>
                <button id="refreshBtn" class="btn-primary">🔄 Refresh</button>
                <button id="exportBtn" class="btn-secondary">📊 Export</button>
            </div>
        </header>

        <!-- Summary Cards -->
        <section class="summary-cards">
            <div class="card">
                <div class="card-icon">📋</div>
                <div class="card-content">
                    <h3>Task Completion Rate</h3>
                    <div class="metric-value">${data.report.summary.completionRate.toFixed(1)}%</div>
                    <div class="metric-change ${data.report.summary.completionRate >= 80 ? 'positive' : 'negative'}">
                        ${data.report.summary.completionRate >= 80 ? '↗' : '↘'} 
                        ${data.report.summary.completionRate >= 80 ? 'Good' : 'Needs Improvement'}
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-icon">✅</div>
                <div class="card-content">
                    <h3>Approval Rate</h3>
                    <div class="metric-value">${this.metricsManager.getApprovalRate().toFixed(1)}%</div>
                    <div class="metric-change positive">
                        ↗ ${data.report.summary.totalTasks} requests processed
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-icon">⚡</div>
                <div class="card-content">
                    <h3>Avg Response Time</h3>
                    <div class="metric-value">${(data.report.summary.averageCompletionTime / 1000).toFixed(1)}s</div>
                    <div class="metric-change ${data.report.summary.averageCompletionTime < 5000 ? 'positive' : 'negative'}">
                        ${data.report.summary.averageCompletionTime < 5000 ? '↗ Fast' : '↘ Slow'}
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-icon">⭐</div>
                <div class="card-content">
                    <h3>Quality Score</h3>
                    <div class="metric-value">${data.report.summary.overallQualityScore.toFixed(0)}/100</div>
                    <div class="metric-change ${data.report.summary.overallQualityScore >= 70 ? 'positive' : 'negative'}">
                        ${data.report.summary.overallQualityScore >= 70 ? '↗ Excellent' : '↘ Fair'}
                    </div>
                </div>
            </div>
        </section>

        <!-- Mode Status -->
        <section class="mode-status">
            <div class="card">
                <h3>🎯 Current Agent Mode</h3>
                <div class="mode-indicator">
                    <div class="mode-badge ${data.modeStatus.currentMode}">
                        ${data.modeConfig.icon} ${data.modeConfig.name}
                    </div>
                    <p class="mode-description">${data.modeConfig.description}</p>
                    <div class="mode-stats">
                        <span>⏱️ Uptime: ${this.formatDuration(data.modeStatus.uptime)}</span>
                        <span>🔢 Operations: ${data.modeStatus.operationCount}</span>
                    </div>
                </div>
            </div>
        </section>

        <!-- Charts Section -->
        <section class="charts-section">
            <div class="chart-container">
                <div class="card">
                    <h3>📊 Task Completion Trends</h3>
                    <canvas id="completionTrendChart"></canvas>
                </div>
            </div>

            <div class="chart-container">
                <div class="card">
                    <h3>🎭 Operations by Mode</h3>
                    <canvas id="modeUsageChart"></canvas>
                </div>
            </div>

            <div class="chart-container">
                <div class="card">
                    <h3>⚡ Performance Metrics</h3>
                    <canvas id="performanceChart"></canvas>
                </div>
            </div>

            <div class="chart-container">
                <div class="card">
                    <h3>🎯 Quality Distribution</h3>
                    <canvas id="qualityChart"></canvas>
                </div>
            </div>
        </section>

        <!-- Recent Activity -->
        <section class="recent-activity">
            <div class="card">
                <h3>📈 Recent Activity</h3>
                <div class="activity-list" id="activityList">
                    ${this.generateActivityHTML(data.report)}
                </div>
            </div>
        </section>

        <!-- Recommendations -->
        <section class="recommendations">
            <div class="card">
                <h3>💡 Recommendations</h3>
                <div class="recommendation-list">
                    ${data.report.recommendations.map(rec => `
                        <div class="recommendation-item">
                            <span class="recommendation-icon">💡</span>
                            <span class="recommendation-text">${rec}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        </section>

        <!-- Error History -->
        <section class="error-history">
            <div class="card">
                <h3>⚠️ Recent Errors</h3>
                <div class="error-list" id="errorList">
                    ${this.generateErrorHistoryHTML(data.errorHistory)}
                </div>
            </div>
        </section>
    </div>

    <script>
        ${this.getJavaScript(data)}
    </script>
</body>
</html>`;
    }

    /**
     * Generate CSS styles
     */
    private getStyles(): string {
        return `
            * {
                margin: 0;
                padding: 0;
                box-sizing: border-box;
            }

            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
                background-color: var(--vscode-editor-background);
                color: var(--vscode-editor-foreground);
                line-height: 1.6;
            }

            .dashboard-container {
                max-width: 1400px;
                margin: 0 auto;
                padding: 20px;
            }

            .dashboard-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 30px;
                padding-bottom: 20px;
                border-bottom: 1px solid var(--vscode-panel-border);
            }

            .dashboard-header h1 {
                font-size: 2.5rem;
                font-weight: 700;
                color: var(--vscode-textLink-foreground);
            }

            .header-controls {
                display: flex;
                gap: 10px;
                align-items: center;
            }

            .header-controls select {
                padding: 8px 12px;
                background: var(--vscode-dropdown-background);
                color: var(--vscode-dropdown-foreground);
                border: 1px solid var(--vscode-dropdown-border);
                border-radius: 4px;
            }

            .btn-primary, .btn-secondary {
                padding: 8px 16px;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-weight: 500;
                transition: all 0.2s;
            }

            .btn-primary {
                background: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
            }

            .btn-primary:hover {
                background: var(--vscode-button-hoverBackground);
            }

            .btn-secondary {
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
            }

            .summary-cards {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
                gap: 20px;
                margin-bottom: 30px;
            }

            .card {
                background: var(--vscode-panel-background);
                border: 1px solid var(--vscode-panel-border);
                border-radius: 8px;
                padding: 20px;
                box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
                transition: transform 0.2s, box-shadow 0.2s;
            }

            .card:hover {
                transform: translateY(-2px);
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
            }

            .summary-cards .card {
                display: flex;
                align-items: center;
                gap: 15px;
            }

            .card-icon {
                font-size: 2rem;
                opacity: 0.8;
            }

            .card-content h3 {
                font-size: 0.9rem;
                color: var(--vscode-descriptionForeground);
                margin-bottom: 8px;
            }

            .metric-value {
                font-size: 2rem;
                font-weight: 700;
                color: var(--vscode-textLink-foreground);
                margin-bottom: 4px;
            }

            .metric-change {
                font-size: 0.8rem;
                font-weight: 500;
            }

            .metric-change.positive {
                color: var(--vscode-gitDecoration-addedResourceForeground, #28a745);
            }

            .metric-change.negative {
                color: var(--vscode-gitDecoration-deletedResourceForeground, #dc3545);
            }

            .mode-status {
                margin-bottom: 30px;
            }

            .mode-indicator {
                text-align: center;
            }

            .mode-badge {
                display: inline-block;
                padding: 10px 20px;
                border-radius: 20px;
                font-weight: 600;
                font-size: 1.1rem;
                margin-bottom: 10px;
            }

            .mode-badge.code {
                background: rgba(0, 255, 0, 0.2);
                color: #00ff00;
                border: 1px solid #00ff00;
            }

            .mode-badge.explain {
                background: rgba(0, 128, 255, 0.2);
                color: #0080ff;
                border: 1px solid #0080ff;
            }

            .mode-badge.refactor {
                background: rgba(255, 128, 0, 0.2);
                color: #ff8000;
                border: 1px solid #ff8000;
            }

            .mode-description {
                color: var(--vscode-descriptionForeground);
                margin-bottom: 15px;
            }

            .mode-stats {
                display: flex;
                justify-content: center;
                gap: 30px;
                font-size: 0.9rem;
                color: var(--vscode-descriptionForeground);
            }

            .charts-section {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
                gap: 20px;
                margin-bottom: 30px;
            }

            .chart-container {
                height: 300px;
            }

            .chart-container .card {
                height: 100%;
                display: flex;
                flex-direction: column;
            }

            .chart-container canvas {
                flex-grow: 1;
                max-height: 250px;
            }

            .recent-activity, .recommendations, .error-history {
                margin-bottom: 30px;
            }

            .activity-list, .error-list {
                max-height: 300px;
                overflow-y: auto;
            }

            .activity-item, .error-item {
                display: flex;
                align-items: center;
                gap: 15px;
                padding: 10px;
                border-bottom: 1px solid var(--vscode-panel-border);
            }

            .activity-item:last-child, .error-item:last-child {
                border-bottom: none;
            }

            .activity-icon, .error-icon {
                font-size: 1.2rem;
                min-width: 24px;
            }

            .activity-content, .error-content {
                flex-grow: 1;
            }

            .activity-title, .error-title {
                font-weight: 500;
                margin-bottom: 4px;
            }

            .activity-time, .error-time {
                font-size: 0.8rem;
                color: var(--vscode-descriptionForeground);
            }

            .recommendation-list {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }

            .recommendation-item {
                display: flex;
                align-items: flex-start;
                gap: 12px;
                padding: 12px;
                background: var(--vscode-editor-background);
                border-radius: 6px;
                border-left: 3px solid var(--vscode-textLink-foreground);
            }

            .recommendation-icon {
                font-size: 1.1rem;
                margin-top: 2px;
            }

            .recommendation-text {
                line-height: 1.5;
            }

            .error-severity {
                padding: 2px 8px;
                border-radius: 12px;
                font-size: 0.7rem;
                font-weight: 500;
                text-transform: uppercase;
            }

            .error-severity.low {
                background: rgba(40, 167, 69, 0.2);
                color: #28a745;
            }

            .error-severity.medium {
                background: rgba(255, 193, 7, 0.2);
                color: #ffc107;
            }

            .error-severity.high {
                background: rgba(220, 53, 69, 0.2);
                color: #dc3545;
            }

            .error-severity.critical {
                background: rgba(108, 117, 125, 0.2);
                color: #6c757d;
            }

            @media (max-width: 768px) {
                .dashboard-header {
                    flex-direction: column;
                    gap: 20px;
                    text-align: center;
                }

                .header-controls {
                    flex-wrap: wrap;
                    justify-content: center;
                }

                .summary-cards {
                    grid-template-columns: 1fr;
                }

                .charts-section {
                    grid-template-columns: 1fr;
                }
            }
        `;
    }

    /**
     * Generate JavaScript for dashboard functionality
     */
    private getJavaScript(data: any): string {
        return `
            const vscode = acquireVsCodeApi();
            let charts = {};

            // Initialize dashboard
            document.addEventListener('DOMContentLoaded', function() {
                initializeCharts();
                setupEventListeners();
            });

            // Setup event listeners
            function setupEventListeners() {
                document.getElementById('refreshBtn').addEventListener('click', function() {
                    vscode.postMessage({ command: 'refresh' });
                });

                document.getElementById('exportBtn').addEventListener('click', function() {
                    vscode.postMessage({ command: 'export' });
                });

                document.getElementById('timeRange').addEventListener('change', function(e) {
                    vscode.postMessage({ command: 'changeTimeRange', timeRange: e.target.value });
                });
            }

            // Initialize charts
            function initializeCharts() {
                const chartData = ${JSON.stringify(data.chartData)};

                // Task Completion Trend Chart
                const completionCtx = document.getElementById('completionTrendChart').getContext('2d');
                charts.completion = new Chart(completionCtx, {
                    type: 'line',
                    data: {
                        labels: chartData.completionTrend.labels,
                        datasets: [{
                            label: 'Completion Rate %',
                            data: chartData.completionTrend.data,
                            borderColor: '#28a745',
                            backgroundColor: 'rgba(40, 167, 69, 0.1)',
                            tension: 0.4,
                            fill: true
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                labels: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                }
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                max: 100,
                                ticks: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                },
                                grid: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-panel-border')
                                }
                            },
                            x: {
                                ticks: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                },
                                grid: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-panel-border')
                                }
                            }
                        }
                    }
                });

                // Mode Usage Chart
                const modeCtx = document.getElementById('modeUsageChart').getContext('2d');
                charts.mode = new Chart(modeCtx, {
                    type: 'doughnut',
                    data: {
                        labels: chartData.modeUsage.labels,
                        datasets: [{
                            data: chartData.modeUsage.data,
                            backgroundColor: ['#00ff00', '#0080ff', '#ff8000'],
                            borderWidth: 2,
                            borderColor: getComputedStyle(document.body).getPropertyValue('--vscode-editor-background')
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                }
                            }
                        }
                    }
                });

                // Performance Chart
                const performanceCtx = document.getElementById('performanceChart').getContext('2d');
                charts.performance = new Chart(performanceCtx, {
                    type: 'bar',
                    data: {
                        labels: chartData.performance.labels,
                        datasets: [{
                            label: 'Avg Response Time (ms)',
                            data: chartData.performance.data,
                            backgroundColor: 'rgba(0, 123, 255, 0.6)',
                            borderColor: '#007bff',
                            borderWidth: 1
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                labels: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                }
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                ticks: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                },
                                grid: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-panel-border')
                                }
                            },
                            x: {
                                ticks: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                },
                                grid: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-panel-border')
                                }
                            }
                        }
                    }
                });

                // Quality Chart
                const qualityCtx = document.getElementById('qualityChart').getContext('2d');
                charts.quality = new Chart(qualityCtx, {
                    type: 'radar',
                    data: {
                        labels: chartData.quality.labels,
                        datasets: [{
                            label: 'Code Quality Metrics',
                            data: chartData.quality.data,
                            borderColor: '#dc3545',
                            backgroundColor: 'rgba(220, 53, 69, 0.2)',
                            pointBackgroundColor: '#dc3545'
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                labels: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                }
                            }
                        },
                        scales: {
                            r: {
                                beginAtZero: true,
                                max: 100,
                                ticks: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                },
                                grid: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-panel-border')
                                },
                                pointLabels: {
                                    color: getComputedStyle(document.body).getPropertyValue('--vscode-editor-foreground')
                                }
                            }
                        }
                    }
                });
            }

            // Handle messages from extension
            window.addEventListener('message', event => {
                const message = event.data;
                
                switch (message.command) {
                    case 'updateData':
                        updateDashboard(message.data);
                        break;
                }
            });

            // Update dashboard with new data
            function updateDashboard(newData) {
                // Update charts
                if (charts.completion) {
                    charts.completion.data = newData.chartData.completionTrend;
                    charts.completion.update();
                }
                
                if (charts.mode) {
                    charts.mode.data = newData.chartData.modeUsage;
                    charts.mode.update();
                }
                
                if (charts.performance) {
                    charts.performance.data = newData.chartData.performance;
                    charts.performance.update();
                }
                
                if (charts.quality) {
                    charts.quality.data = newData.chartData.quality;
                    charts.quality.update();
                }

                // Update activity list
                document.getElementById('activityList').innerHTML = newData.activityHTML;
                
                // Update error list
                document.getElementById('errorList').innerHTML = newData.errorHTML;
            }

            // Utility function to format dates
            function formatDate(date) {
                return new Date(date).toLocaleString();
            }
        `;
    }

    /**
     * Generate activity HTML
     */
    private generateActivityHTML(report: EvaluationReport): string {
        const recentTasks = report.taskMetrics
            .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
            .slice(0, 10);

        return recentTasks.map(task => `
            <div class="activity-item">
                <div class="activity-icon">
                    ${task.status === 'completed' ? '✅' : task.status === 'failed' ? '❌' : '⏳'}
                </div>
                <div class="activity-content">
                    <div class="activity-title">${task.taskType} (${task.mode} mode)</div>
                    <div class="activity-time">
                        ${task.startTime.toLocaleString()}
                        ${task.duration ? ` • ${(task.duration / 1000).toFixed(1)}s` : ''}
                    </div>
                </div>
            </div>
        `).join('');
    }

    /**
     * Generate error history HTML
     */
    private generateErrorHistoryHTML(errorHistory: any[]): string {
        return errorHistory.slice(0, 10).map(error => `
            <div class="error-item">
                <div class="error-icon">⚠️</div>
                <div class="error-content">
                    <div class="error-title">${error.operation}</div>
                    <div class="error-message">${error.userFriendlyMessage}</div>
                    <div class="error-time">
                        ${error.timestamp.toLocaleString()}
                        <span class="error-severity ${error.severity}">${error.severity}</span>
                    </div>
                </div>
            </div>
        `).join('');
    }

    /**
     * Get dashboard data
     */
    private getDashboardData(): any {
        const report = this.metricsManager.generateReport('last-week');
        const modeStatus = this.modeManager.getModeStatus();
        const modeConfig = this.modeManager.getModeConfiguration(modeStatus.currentMode);
        const errorHistory = this.productionManager.getErrorHistory();

        return {
            report,
            modeStatus,
            modeConfig,
            errorHistory,
            chartData: this.generateChartData(report),
            activityHTML: this.generateActivityHTML(report),
            errorHTML: this.generateErrorHistoryHTML(errorHistory)
        };
    }

    /**
     * Generate chart data
     */
    private generateChartData(report: EvaluationReport): any {
        // Generate completion trend data (last 7 days)
        const completionTrend = this.generateCompletionTrendData(report);
        
        // Generate mode usage data
        const modeUsage = this.generateModeUsageData(report);
        
        // Generate performance data
        const performance = this.generatePerformanceData(report);
        
        // Generate quality data
        const quality = this.generateQualityData(report);

        return {
            completionTrend,
            modeUsage,
            performance,
            quality
        };
    }

    /**
     * Generate completion trend data
     */
    private generateCompletionTrendData(report: EvaluationReport): any {
        const labels = [];
        const data = [];
        
        // Generate last 7 days
        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            labels.push(date.toLocaleDateString());
            
            // Calculate completion rate for this day
            const dayTasks = report.taskMetrics.filter(task => {
                const taskDate = new Date(task.startTime);
                return taskDate.toDateString() === date.toDateString();
            });
            
            const completionRate = dayTasks.length > 0 
                ? (dayTasks.filter(t => t.status === 'completed').length / dayTasks.length) * 100
                : 0;
            
            data.push(completionRate);
        }

        return { labels, data };
    }

    /**
     * Generate mode usage data
     */
    private generateModeUsageData(report: EvaluationReport): any {
        const modeStats = report.analytics.operationsByMode;
        
        return {
            labels: Object.keys(modeStats),
            data: Object.values(modeStats)
        };
    }

    /**
     * Generate performance data
     */
    private generatePerformanceData(report: EvaluationReport): any {
        const operationTypes = [...new Set(report.performanceMetrics.map(m => m.operation))];
        
        const labels = operationTypes.slice(0, 6); // Top 6 operations
        const data = labels.map(operation => {
            const opMetrics = report.performanceMetrics.filter(m => m.operation === operation);
            const avgTime = opMetrics.length > 0
                ? opMetrics.reduce((sum, m) => sum + m.duration, 0) / opMetrics.length
                : 0;
            return avgTime;
        });

        return { labels, data };
    }

    /**
     * Generate quality data
     */
    private generateQualityData(report: EvaluationReport): any {
        if (report.qualityMetrics.length === 0) {
            return {
                labels: ['Maintainability', 'Test Coverage', 'Complexity', 'Code Smells'],
                data: [0, 0, 0, 0]
            };
        }

        const latest = report.qualityMetrics[report.qualityMetrics.length - 1];
        
        return {
            labels: ['Maintainability', 'Test Coverage', 'Complexity', 'Code Smells'],
            data: [
                latest.metrics.maintainabilityIndex,
                latest.metrics.testCoverage,
                Math.max(0, 100 - latest.metrics.complexity * 10), // Invert complexity
                Math.max(0, 100 - latest.metrics.codeSmells * 20) // Invert code smells
            ]
        };
    }

    /**
     * Handle webview messages
     */
    private async handleWebviewMessage(message: any): Promise<void> {
        switch (message.command) {
            case 'refresh':
                this.updateDashboard();
                break;
                
            case 'export':
                await this.exportDashboardData();
                break;
                
            case 'changeTimeRange':
                // Update dashboard with new time range
                this.updateDashboard();
                break;
        }
    }

    /**
     * Export dashboard data
     */
    private async exportDashboardData(): Promise<void> {
        try {
            const data = this.metricsManager.exportMetrics();
            const uri = await vscode.window.showSaveDialog({
                defaultUri: vscode.Uri.file('agent-metrics-export.json'),
                filters: {
                    'JSON Files': ['json']
                }
            });

            if (uri) {
                await vscode.workspace.fs.writeFile(uri, Buffer.from(data));
                vscode.window.showInformationMessage(`Metrics exported to ${uri.fsPath}`);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to export metrics: ${error}`);
        }
    }

    /**
     * Setup auto-refresh for dashboard
     */
    private setupAutoRefresh(): void {
        const refreshInterval = setInterval(() => {
            if (this.panel?.visible) {
                this.updateDashboard();
            }
        }, 30000); // Refresh every 30 seconds

        this.panel?.onDidDispose(() => {
            clearInterval(refreshInterval);
        });
    }

    /**
     * Format duration in milliseconds to human readable
     */
    private formatDuration(ms: number): string {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (days > 0) return `${days}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
        return `${seconds}s`;
    }

    /**
     * Dispose dashboard
     */
    dispose(): void {
        this.panel?.dispose();
    }
}
