import * as vscode from 'vscode';
import * as path from 'path';
import { TerminalManager, TerminalResult } from './terminalManager';
import { EventEmitter } from 'events';

export interface TestResult {
    testFile: string;
    testName: string;
    status: 'passed' | 'failed' | 'skipped' | 'pending';
    duration: number;
    error?: string;
    output?: string;
}

export interface TestSuiteResult {
    suiteName: string;
    totalTests: number;
    passedTests: number;
    failedTests: number;
    skippedTests: number;
    duration: number;
    tests: TestResult[];
    coverage?: CoverageReport;
}

export interface CoverageReport {
    lines: { total: number; covered: number; percentage: number };
    functions: { total: number; covered: number; percentage: number };
    branches: { total: number; covered: number; percentage: number };
    statements: { total: number; covered: number; percentage: number };
}

export interface CodeAnalysisResult {
    file: string;
    issues: CodeIssue[];
    metrics: CodeMetrics;
    syntaxErrors: SyntaxError[];
}

export interface CodeIssue {
    line: number;
    column: number;
    severity: 'error' | 'warning' | 'info';
    message: string;
    rule: string;
    suggestion?: string;
}

export interface CodeMetrics {
    linesOfCode: number;
    complexity: number;
    maintainabilityIndex: number;
    duplicatedLines: number;
}

export interface SyntaxError {
    line: number;
    column: number;
    message: string;
    severity: 'error' | 'warning';
}

export class CodeEvaluationEngine extends EventEmitter {
    private testRunners: Map<string, TestRunner> = new Map();
    private linters: Map<string, Linter> = new Map();
    private lastTestResults: Map<string, TestSuiteResult> = new Map();
    private lastAnalysisResults: Map<string, CodeAnalysisResult> = new Map();

    constructor(
        private terminalManager: TerminalManager,
        private context: vscode.ExtensionContext
    ) {
        super();
        this.initializeTestRunners();
        this.initializeLinters();
    }

    /**
     * Execute tests for the current workspace or specific files
     */
    async executeTests(options?: {
        testFiles?: string[];
        testPattern?: string;
        coverage?: boolean;
        watch?: boolean;
    }): Promise<TestSuiteResult> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            throw new Error('No workspace folder found');
        }

        const projectType = await this.detectProjectType(workspaceFolder.uri.fsPath);
        const testRunner = this.testRunners.get(projectType);
        
        if (!testRunner) {
            throw new Error(`No test runner available for project type: ${projectType}`);
        }

        console.log(`[CodeEvaluationEngine] Running tests with ${projectType} runner`);
        
        try {
            const result = await testRunner.runTests(workspaceFolder.uri.fsPath, options);
            this.lastTestResults.set(workspaceFolder.uri.fsPath, result);
            
            this.emit('testsCompleted', result);
            
            // Show test results in output channel
            this.showTestResults(result);
            
            return result;
        } catch (error) {
            console.error('[CodeEvaluationEngine] Test execution failed:', error);
            this.emit('testsFailed', error);
            throw error;
        }
    }

    /**
     * Analyze code quality for files
     */
    async analyzeCode(files?: string[]): Promise<CodeAnalysisResult[]> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            throw new Error('No workspace folder found');
        }

        const targetFiles = files || await this.getSourceFiles(workspaceFolder.uri.fsPath);
        const results: CodeAnalysisResult[] = [];

        for (const file of targetFiles) {
            try {
                const analysisResult = await this.analyzeFile(file);
                results.push(analysisResult);
                this.lastAnalysisResults.set(file, analysisResult);
            } catch (error) {
                console.error(`[CodeEvaluationEngine] Failed to analyze ${file}:`, error);
            }
        }

        this.emit('analysisCompleted', results);
        this.showAnalysisResults(results);
        
        return results;
    }

    /**
     * Detect syntax errors in code
     */
    async detectSyntaxErrors(file: string): Promise<SyntaxError[]> {
        const projectType = await this.detectProjectType(path.dirname(file));
        const linter = this.linters.get(projectType);
        
        if (!linter) {
            return [];
        }

        try {
            return await linter.checkSyntax(file);
        } catch (error) {
            console.error(`[CodeEvaluationEngine] Syntax check failed for ${file}:`, error);
            return [];
        }
    }

    /**
     * Get test results for a file or workspace
     */
    getTestResults(path?: string): TestSuiteResult | undefined {
        if (path) {
            return this.lastTestResults.get(path);
        }
        
        // Return the most recent test results
        const results = Array.from(this.lastTestResults.values());
        return results[results.length - 1];
    }

    /**
     * Get analysis results for a file
     */
    getAnalysisResults(file: string): CodeAnalysisResult | undefined {
        return this.lastAnalysisResults.get(file);
    }

    /**
     * Generate test suggestions based on code
     */
    async generateTestSuggestions(file: string): Promise<string[]> {
        const content = await vscode.workspace.fs.readFile(vscode.Uri.file(file));
        const text = content.toString();
        
        const suggestions: string[] = [];
        
        // Analyze functions that need tests
        const functionMatches = text.match(/(?:function|const|let|var)\s+(\w+)\s*[=\(]/g);
        if (functionMatches) {
            functionMatches.forEach(match => {
                const functionName = match.match(/(\w+)/)?.[1];
                if (functionName) {
                    suggestions.push(`Add test for function: ${functionName}`);
                }
            });
        }

        // Check for edge cases
        if (text.includes('if') || text.includes('switch')) {
            suggestions.push('Add tests for conditional logic branches');
        }
        
        if (text.includes('throw') || text.includes('error')) {
            suggestions.push('Add tests for error handling');
        }

        return suggestions;
    }

    private async analyzeFile(file: string): Promise<CodeAnalysisResult> {
        const projectType = await this.detectProjectType(path.dirname(file));
        const linter = this.linters.get(projectType);
        
        const result: CodeAnalysisResult = {
            file,
            issues: [],
            metrics: {
                linesOfCode: 0,
                complexity: 0,
                maintainabilityIndex: 0,
                duplicatedLines: 0
            },
            syntaxErrors: []
        };

        // Get file content for analysis
        const content = await vscode.workspace.fs.readFile(vscode.Uri.file(file));
        const text = content.toString();
        const lines = text.split('\n');
        
        result.metrics.linesOfCode = lines.filter(line => line.trim().length > 0).length;

        // Use linter if available
        if (linter) {
            try {
                result.issues = await linter.analyzeCode(file);
                result.syntaxErrors = await linter.checkSyntax(file);
            } catch (error) {
                console.error(`[CodeEvaluationEngine] Linting failed for ${file}:`, error);
            }
        }

        // Calculate complexity (basic implementation)
        result.metrics.complexity = this.calculateComplexity(text);
        result.metrics.maintainabilityIndex = this.calculateMaintainabilityIndex(result.metrics);

        return result;
    }

    private calculateComplexity(code: string): number {
        // Simple cyclomatic complexity calculation
        let complexity = 1; // Base complexity
        
        const complexityKeywords = ['if', 'else', 'while', 'for', 'switch', 'case', 'catch', '&&', '||', '?'];
        
        for (const keyword of complexityKeywords) {
            const matches = code.match(new RegExp(`\\b${keyword}\\b`, 'g'));
            if (matches) {
                complexity += matches.length;
            }
        }
        
        return complexity;
    }

    private calculateMaintainabilityIndex(metrics: CodeMetrics): number {
        // Simplified maintainability index calculation
        const halsteadVolume = Math.max(metrics.linesOfCode * 2, 1);
        const halsteadDifficulty = Math.max(metrics.complexity, 1);
        
        return Math.max(0, Math.min(100, 
            171 - 5.2 * Math.log(halsteadVolume) - 0.23 * metrics.complexity - 16.2 * Math.log(metrics.linesOfCode)
        ));
    }

    private async detectProjectType(projectPath: string): Promise<string> {
        try {
            // Check for package.json (Node.js/JavaScript/TypeScript)
            const packageJsonPath = path.join(projectPath, 'package.json');
            try {
                await vscode.workspace.fs.stat(vscode.Uri.file(packageJsonPath));
                return 'nodejs';
            } catch {}

            // Check for requirements.txt or setup.py (Python)
            const pythonFiles = ['requirements.txt', 'setup.py', 'pyproject.toml'];
            for (const file of pythonFiles) {
                try {
                    await vscode.workspace.fs.stat(vscode.Uri.file(path.join(projectPath, file)));
                    return 'python';
                } catch {}
            }

            // Check for pom.xml or build.gradle (Java)
            const javaFiles = ['pom.xml', 'build.gradle', 'build.gradle.kts'];
            for (const file of javaFiles) {
                try {
                    await vscode.workspace.fs.stat(vscode.Uri.file(path.join(projectPath, file)));
                    return 'java';
                } catch {}
            }

            // Check for Cargo.toml (Rust)
            try {
                await vscode.workspace.fs.stat(vscode.Uri.file(path.join(projectPath, 'Cargo.toml')));
                return 'rust';
            } catch {}

            // Default to generic
            return 'generic';
        } catch (error) {
            console.error('[CodeEvaluationEngine] Project type detection failed:', error);
            return 'generic';
        }
    }

    private async getSourceFiles(projectPath: string): Promise<string[]> {
        const files: string[] = [];
        const projectType = await this.detectProjectType(projectPath);
        
        const extensions = this.getSourceFileExtensions(projectType);
        
        try {
            const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(projectPath));
            
            for (const [name, type] of entries) {
                if (type === vscode.FileType.File) {
                    const ext = path.extname(name);
                    if (extensions.includes(ext)) {
                        files.push(path.join(projectPath, name));
                    }
                } else if (type === vscode.FileType.Directory && !name.startsWith('.') && name !== 'node_modules') {
                    const subFiles = await this.getSourceFiles(path.join(projectPath, name));
                    files.push(...subFiles);
                }
            }
        } catch (error) {
            console.error('[CodeEvaluationEngine] Failed to read directory:', error);
        }
        
        return files;
    }

    private getSourceFileExtensions(projectType: string): string[] {
        switch (projectType) {
            case 'nodejs':
                return ['.js', '.ts', '.jsx', '.tsx', '.mjs', '.cjs'];
            case 'python':
                return ['.py', '.pyx', '.pyi'];
            case 'java':
                return ['.java', '.kt', '.scala'];
            case 'rust':
                return ['.rs'];
            default:
                return ['.js', '.ts', '.py', '.java', '.rs', '.go', '.cpp', '.c', '.h', '.cs'];
        }
    }

    private initializeTestRunners(): void {
        this.testRunners.set('nodejs', new NodeJSTestRunner(this.terminalManager));
        this.testRunners.set('python', new PythonTestRunner(this.terminalManager));
        this.testRunners.set('java', new JavaTestRunner(this.terminalManager));
        this.testRunners.set('generic', new GenericTestRunner(this.terminalManager));
    }

    private initializeLinters(): void {
        this.linters.set('nodejs', new NodeJSLinter(this.terminalManager));
        this.linters.set('python', new PythonLinter(this.terminalManager));
        this.linters.set('java', new JavaLinter(this.terminalManager));
    }

    private showTestResults(results: TestSuiteResult): void {
        const channel = vscode.window.createOutputChannel('Cursor Agent - Test Results');
        channel.clear();
        
        channel.appendLine(`=== Test Results for ${results.suiteName} ===`);
        channel.appendLine(`Total: ${results.totalTests}, Passed: ${results.passedTests}, Failed: ${results.failedTests}, Skipped: ${results.skippedTests}`);
        channel.appendLine(`Duration: ${results.duration}ms`);
        channel.appendLine('');
        
        if (results.coverage) {
            channel.appendLine('=== Coverage Report ===');
            channel.appendLine(`Lines: ${results.coverage.lines.percentage.toFixed(2)}% (${results.coverage.lines.covered}/${results.coverage.lines.total})`);
            channel.appendLine(`Functions: ${results.coverage.functions.percentage.toFixed(2)}% (${results.coverage.functions.covered}/${results.coverage.functions.total})`);
            channel.appendLine('');
        }
        
        for (const test of results.tests) {
            const status = test.status.toUpperCase();
            channel.appendLine(`[${status}] ${test.testName} (${test.duration}ms)`);
            if (test.error) {
                channel.appendLine(`  Error: ${test.error}`);
            }
        }
        
        channel.show();
    }

    private showAnalysisResults(results: CodeAnalysisResult[]): void {
        const channel = vscode.window.createOutputChannel('Cursor Agent - Code Analysis');
        channel.clear();
        
        channel.appendLine('=== Code Analysis Results ===');
        
        for (const result of results) {
            channel.appendLine(`\nFile: ${result.file}`);
            channel.appendLine(`Lines of Code: ${result.metrics.linesOfCode}`);
            channel.appendLine(`Complexity: ${result.metrics.complexity}`);
            channel.appendLine(`Maintainability Index: ${result.metrics.maintainabilityIndex.toFixed(2)}`);
            
            if (result.issues.length > 0) {
                channel.appendLine('\nIssues:');
                for (const issue of result.issues) {
                    channel.appendLine(`  Line ${issue.line}: [${issue.severity.toUpperCase()}] ${issue.message} (${issue.rule})`);
                }
            }
            
            if (result.syntaxErrors.length > 0) {
                channel.appendLine('\nSyntax Errors:');
                for (const error of result.syntaxErrors) {
                    channel.appendLine(`  Line ${error.line}: ${error.message}`);
                }
            }
        }
        
        channel.show();
    }
}

// Abstract base classes for test runners and linters
abstract class TestRunner {
    constructor(protected terminalManager: TerminalManager) {}
    abstract runTests(projectPath: string, options?: any): Promise<TestSuiteResult>;
}

abstract class Linter {
    constructor(protected terminalManager: TerminalManager) {}
    abstract analyzeCode(file: string): Promise<CodeIssue[]>;
    abstract checkSyntax(file: string): Promise<SyntaxError[]>;
}

// Concrete implementations
class NodeJSTestRunner extends TestRunner {
    async runTests(projectPath: string, options?: any): Promise<TestSuiteResult> {
        const packageJsonPath = path.join(projectPath, 'package.json');
        let testCommand = 'npm test';
        
        try {
            const packageJson = JSON.parse(await vscode.workspace.fs.readFile(vscode.Uri.file(packageJsonPath)).then(data => data.toString()));
            if (packageJson.scripts?.test) {
                testCommand = 'npm test';
            } else if (packageJson.devDependencies?.jest) {
                testCommand = 'npx jest';
            } else if (packageJson.devDependencies?.mocha) {
                testCommand = 'npx mocha';
            }
        } catch (error) {
            console.warn('[NodeJSTestRunner] Could not read package.json, using default test command');
        }

        if (options?.coverage) {
            testCommand += ' --coverage';
        }

        const result = await this.terminalManager.runCommand(testCommand, {
            workingDirectory: projectPath
        });

        return this.parseNodeJSTestOutput(result, projectPath);
    }

    private parseNodeJSTestOutput(result: TerminalResult, projectPath: string): TestSuiteResult {
        // Basic parsing - in a real implementation, you'd parse specific test framework outputs
        const output = result.output;
        const lines = output.split('\n');
        
        const tests: TestResult[] = [];
        let totalTests = 0;
        let passedTests = 0;
        let failedTests = 0;
        
        // Parse Jest/Mocha output (simplified)
        for (const line of lines) {
            if (line.includes('✓') || line.includes('✔')) {
                passedTests++;
                totalTests++;
                tests.push({
                    testFile: projectPath,
                    testName: line.trim(),
                    status: 'passed',
                    duration: 0
                });
            } else if (line.includes('✗') || line.includes('✘') || line.includes('×')) {
                failedTests++;
                totalTests++;
                tests.push({
                    testFile: projectPath,
                    testName: line.trim(),
                    status: 'failed',
                    duration: 0,
                    error: 'Test failed'
                });
            }
        }

        return {
            suiteName: path.basename(projectPath),
            totalTests,
            passedTests,
            failedTests,
            skippedTests: 0,
            duration: result.duration,
            tests
        };
    }
}

class PythonTestRunner extends TestRunner {
    async runTests(projectPath: string, options?: any): Promise<TestSuiteResult> {
        let testCommand = 'python -m pytest';
        
        // Check if pytest is available, otherwise use unittest
        try {
            await this.terminalManager.runCommand('python -m pytest --version', { workingDirectory: projectPath });
        } catch {
            testCommand = 'python -m unittest discover';
        }

        if (options?.coverage) {
            testCommand = 'python -m pytest --cov=.';
        }

        const result = await this.terminalManager.runCommand(testCommand, {
            workingDirectory: projectPath
        });

        return this.parsePythonTestOutput(result, projectPath);
    }

    private parsePythonTestOutput(result: TerminalResult, projectPath: string): TestSuiteResult {
        // Simplified Python test output parsing
        const output = result.output;
        const tests: TestResult[] = [];
        
        return {
            suiteName: path.basename(projectPath),
            totalTests: 0,
            passedTests: 0,
            failedTests: 0,
            skippedTests: 0,
            duration: result.duration,
            tests
        };
    }
}

class JavaTestRunner extends TestRunner {
    async runTests(projectPath: string, options?: any): Promise<TestSuiteResult> {
        let testCommand = 'mvn test';
        
        // Check for Gradle
        try {
            await vscode.workspace.fs.stat(vscode.Uri.file(path.join(projectPath, 'build.gradle')));
            testCommand = 'gradle test';
        } catch {}

        const result = await this.terminalManager.runCommand(testCommand, {
            workingDirectory: projectPath
        });

        return this.parseJavaTestOutput(result, projectPath);
    }

    private parseJavaTestOutput(result: TerminalResult, projectPath: string): TestSuiteResult {
        // Simplified Java test output parsing
        return {
            suiteName: path.basename(projectPath),
            totalTests: 0,
            passedTests: 0,
            failedTests: 0,
            skippedTests: 0,
            duration: result.duration,
            tests: []
        };
    }
}

class GenericTestRunner extends TestRunner {
    async runTests(projectPath: string, options?: any): Promise<TestSuiteResult> {
        throw new Error('No specific test runner available for this project type');
    }
}

class NodeJSLinter extends Linter {
    async analyzeCode(file: string): Promise<CodeIssue[]> {
        try {
            const result = await this.terminalManager.runCommand(`npx eslint "${file}" --format json`, {
                workingDirectory: path.dirname(file)
            });

            if (result.exitCode === 0 || result.output.trim().startsWith('[')) {
                return this.parseESLintOutput(result.output);
            }
        } catch (error) {
            console.warn('[NodeJSLinter] ESLint not available, skipping analysis');
        }
        
        return [];
    }

    async checkSyntax(file: string): Promise<SyntaxError[]> {
        try {
            const result = await this.terminalManager.runCommand(`node -c "${file}"`, {
                workingDirectory: path.dirname(file)
            });

            if (result.exitCode !== 0) {
                return [{
                    line: 1,
                    column: 1,
                    message: result.error || 'Syntax error',
                    severity: 'error'
                }];
            }
        } catch (error) {
            return [{
                line: 1,
                column: 1,
                message: 'Could not check syntax',
                severity: 'error'
            }];
        }
        
        return [];
    }

    private parseESLintOutput(output: string): CodeIssue[] {
        try {
            const eslintResults = JSON.parse(output);
            const issues: CodeIssue[] = [];
            
            for (const fileResult of eslintResults) {
                for (const message of fileResult.messages) {
                    issues.push({
                        line: message.line || 1,
                        column: message.column || 1,
                        severity: message.severity === 2 ? 'error' : 'warning',
                        message: message.message,
                        rule: message.ruleId || 'unknown'
                    });
                }
            }
            
            return issues;
        } catch (error) {
            console.error('[NodeJSLinter] Failed to parse ESLint output:', error);
            return [];
        }
    }
}

class PythonLinter extends Linter {
    async analyzeCode(file: string): Promise<CodeIssue[]> {
        try {
            const result = await this.terminalManager.runCommand(`python -m flake8 "${file}" --format="%(path)s:%(row)d:%(col)d: %(code)s %(text)s"`, {
                workingDirectory: path.dirname(file)
            });

            return this.parseFlake8Output(result.output);
        } catch (error) {
            console.warn('[PythonLinter] Flake8 not available, skipping analysis');
            return [];
        }
    }

    async checkSyntax(file: string): Promise<SyntaxError[]> {
        try {
            const result = await this.terminalManager.runCommand(`python -m py_compile "${file}"`, {
                workingDirectory: path.dirname(file)
            });

            if (result.exitCode !== 0) {
                return [{
                    line: 1,
                    column: 1,
                    message: result.error || 'Syntax error',
                    severity: 'error'
                }];
            }
        } catch (error) {
            return [{
                line: 1,
                column: 1,
                message: 'Could not check syntax',
                severity: 'error'
            }];
        }
        
        return [];
    }

    private parseFlake8Output(output: string): CodeIssue[] {
        const issues: CodeIssue[] = [];
        const lines = output.split('\n');
        
        for (const line of lines) {
            const match = line.match(/^([^:]+):(\d+):(\d+): (\w+) (.+)$/);
            if (match) {
                const [, , lineNum, col, code, message] = match;
                issues.push({
                    line: parseInt(lineNum),
                    column: parseInt(col),
                    severity: code.startsWith('E') ? 'error' : 'warning',
                    message,
                    rule: code
                });
            }
        }
        
        return issues;
    }
}

class JavaLinter extends Linter {
    async analyzeCode(file: string): Promise<CodeIssue[]> {
        // Simplified Java linting - could use SpotBugs, PMD, etc.
        return [];
    }

    async checkSyntax(file: string): Promise<SyntaxError[]> {
        try {
            const result = await this.terminalManager.runCommand(`javac -cp . "${file}"`, {
                workingDirectory: path.dirname(file)
            });

            if (result.exitCode !== 0) {
                return [{
                    line: 1,
                    column: 1,
                    message: result.error || 'Syntax error',
                    severity: 'error'
                }];
            }
        } catch (error) {
            return [{
                line: 1,
                column: 1,
                message: 'Could not check syntax',
                severity: 'error'
            }];
        }
        
        return [];
    }
}
