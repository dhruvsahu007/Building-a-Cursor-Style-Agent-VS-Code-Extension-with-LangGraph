import * as vscode from 'vscode';
import { CodeEditingManager } from '../core/codeEditingManager';
import { SearchManager, SearchResult } from '../core/searchManager';

export interface EditContext {
    instruction: string;
    editor: vscode.TextEditor;
    selectedText?: string;
    cursorPosition: vscode.Position;
    documentContext: string;
}

export interface EditStrategy {
    type: 'replace' | 'insert' | 'search-replace' | 'refactor';
    confidence: number;
    description: string;
    operations: any[];
    requiresApproval?: boolean;
    isDestructive?: boolean;
}

export class SmartEditNode {
    private codeEditingManager: CodeEditingManager;
    private searchManager: SearchManager;

    constructor(codeEditingManager: CodeEditingManager, searchManager: SearchManager) {
        this.codeEditingManager = codeEditingManager;
        this.searchManager = searchManager;
    }

    /**
     * Analyze the edit instruction and determine the best strategy
     */
    async analyzeEditInstruction(context: EditContext): Promise<EditStrategy> {
        const instruction = context.instruction.toLowerCase();
        const strategies: EditStrategy[] = [];

        // Pattern matching for different edit types
        if (this.isReplaceOperation(instruction)) {
            strategies.push(await this.createReplaceStrategy(context));
        }

        if (this.isInsertOperation(instruction)) {
            strategies.push(await this.createInsertStrategy(context));
        }

        if (this.isSearchReplaceOperation(instruction)) {
            strategies.push(await this.createSearchReplaceStrategy(context));
        }

        if (this.isRefactorOperation(instruction)) {
            strategies.push(await this.createRefactorStrategy(context));
        }

        // Return the strategy with highest confidence
        if (strategies.length === 0) {
            return this.createDefaultStrategy(context);
        }

        return strategies.reduce((best, current) => 
            current.confidence > best.confidence ? current : best
        );
    }

    private isReplaceOperation(instruction: string): boolean {
        const replaceKeywords = ['replace', 'change', 'modify', 'update', 'fix'];
        return replaceKeywords.some(keyword => instruction.includes(keyword));
    }

    private isInsertOperation(instruction: string): boolean {
        const insertKeywords = ['add', 'insert', 'create', 'append', 'prepend'];
        return insertKeywords.some(keyword => instruction.includes(keyword));
    }

    private isSearchReplaceOperation(instruction: string): boolean {
        const searchReplaceKeywords = ['find and replace', 'search and replace', 'replace all'];
        return searchReplaceKeywords.some(keyword => instruction.includes(keyword));
    }

    private isRefactorOperation(instruction: string): boolean {
        const refactorKeywords = ['refactor', 'extract', 'rename', 'move', 'organize'];
        return refactorKeywords.some(keyword => instruction.includes(keyword));
    }

    private async createReplaceStrategy(context: EditContext): Promise<EditStrategy> {
        const confidence = context.selectedText ? 0.9 : 0.6;
        const isDestructive = this.isDestructiveOperation(context.instruction);
        
        return {
            type: 'replace',
            confidence,
            description: `Replace ${context.selectedText ? 'selected text' : 'text at cursor'}`,
            requiresApproval: true,
            isDestructive,
            operations: [{
                type: 'replace',
                range: context.editor.selection,
                newText: await this.generateReplacement(context)
            }]
        };
    }

    private async createInsertStrategy(context: EditContext): Promise<EditStrategy> {
        return {
            type: 'insert',
            confidence: 0.8,
            description: 'Insert new code at cursor position',
            requiresApproval: false,
            isDestructive: false,
            operations: [{
                type: 'insert',
                position: context.cursorPosition,
                text: await this.generateInsertion(context)
            }]
        };
    }

    private async createSearchReplaceStrategy(context: EditContext): Promise<EditStrategy> {
        const searchTerms = this.extractSearchTerms(context.instruction);
        
        return {
            type: 'search-replace',
            confidence: 0.7,
            description: `Search and replace pattern: ${searchTerms.search} → ${searchTerms.replace}`,
            requiresApproval: true,
            isDestructive: false,
            operations: [{
                type: 'search-replace',
                searchPattern: searchTerms.search,
                replaceText: searchTerms.replace,
                useRegex: this.containsRegexPattern(searchTerms.search)
            }]
        };
    }

    private async createRefactorStrategy(context: EditContext): Promise<EditStrategy> {
        return {
            type: 'refactor',
            confidence: 0.6,
            description: 'Refactor code based on instruction',
            requiresApproval: true,
            isDestructive: this.isDestructiveOperation(context.instruction),
            operations: await this.generateRefactorOperations(context)
        };
    }

    private createDefaultStrategy(context: EditContext): EditStrategy {
        return {
            type: 'insert',
            confidence: 0.3,
            description: 'Default: Insert comment with instruction',
            requiresApproval: false,
            isDestructive: false,
            operations: [{
                type: 'insert',
                position: context.cursorPosition,
                text: `// TODO: ${context.instruction}`
            }]
        };
    }

    /**
     * Check if operation is destructive
     */
    private isDestructiveOperation(instruction: string): boolean {
        const destructiveKeywords = ['delete', 'remove', 'clear', 'wipe', 'erase', 'drop'];
        return destructiveKeywords.some(keyword => instruction.toLowerCase().includes(keyword));
    }

    /**
     * Execute the selected edit strategy
     */
    async executeStrategy(strategy: EditStrategy, context: EditContext): Promise<boolean> {
        try {
            switch (strategy.type) {
                case 'replace':
                    return await this.executeReplaceStrategy(strategy, context);
                
                case 'insert':
                    return await this.executeInsertStrategy(strategy, context);
                
                case 'search-replace':
                    return await this.executeSearchReplaceStrategy(strategy, context);
                
                case 'refactor':
                    return await this.executeRefactorStrategy(strategy, context);
                
                default:
                    throw new Error(`Unknown strategy type: ${strategy.type}`);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to execute strategy: ${error}`);
            return false;
        }
    }

    private async executeReplaceStrategy(strategy: EditStrategy, context: EditContext): Promise<boolean> {
        const operation = strategy.operations[0];
        const range = context.editor.selection.isEmpty 
            ? new vscode.Range(context.cursorPosition, context.cursorPosition)
            : context.editor.selection;
        
        return await this.codeEditingManager.replaceText(
            context.editor,
            range,
            operation.newText,
            strategy.description,
            strategy.requiresApproval
        );
    }

    private async executeInsertStrategy(strategy: EditStrategy, context: EditContext): Promise<boolean> {
        const operation = strategy.operations[0];
        
        return await this.codeEditingManager.insertAtCursor(
            context.editor,
            operation.text,
            strategy.description,
            strategy.requiresApproval
        );
    }

    private async executeSearchReplaceStrategy(strategy: EditStrategy, context: EditContext): Promise<boolean> {
        const operation = strategy.operations[0];
        
        const count = await this.codeEditingManager.searchAndReplace(
            context.editor,
            operation.searchPattern,
            operation.replaceText,
            operation.useRegex
        );
        
        return count > 0;
    }

    private async executeRefactorStrategy(strategy: EditStrategy, context: EditContext): Promise<boolean> {
        // For now, implement basic refactoring
        // In a real implementation, this would use language-specific refactoring tools
        
        const operation = strategy.operations[0];
        
        if (operation.type === 'insert') {
            return await this.codeEditingManager.insertAtCursor(
                context.editor,
                operation.text,
                strategy.description,
                strategy.requiresApproval
            );
        }
        
        return false;
    }

    // Helper methods for generating code

    private async generateReplacement(context: EditContext): Promise<string> {
        // This would typically use an AI model to generate the replacement
        // For now, return a smart placeholder based on context
        
        const instruction = context.instruction.toLowerCase();
        const selectedText = context.selectedText || '';
        
        if (instruction.includes('error handling')) {
            return this.generateErrorHandling(selectedText);
        }
        
        if (instruction.includes('log') || instruction.includes('console')) {
            return this.generateLogging(selectedText);
        }
        
        if (instruction.includes('comment')) {
            return `/* ${context.instruction} */\n${selectedText}`;
        }
        
        return `/* Generated replacement for: ${context.instruction} */\n${selectedText}`;
    }

    private generateErrorHandling(originalCode: string): string {
        return `try {
    ${originalCode}
} catch (error) {
    console.error('Error:', error);
    // Handle error appropriately
}`;
    }

    private generateLogging(originalCode: string): string {
        return `console.log('Executing:', '${originalCode}');
${originalCode}
console.log('Completed');`;
    }

    private async generateInsertion(context: EditContext): Promise<string> {
        // This would typically use an AI model to generate the insertion
        // For now, return a placeholder based on the instruction
        
        const instruction = context.instruction.toLowerCase();
        
        if (instruction.includes('function')) {
            return this.generateFunctionTemplate(context.instruction);
        }
        
        if (instruction.includes('class')) {
            return this.generateClassTemplate(context.instruction);
        }
        
        if (instruction.includes('comment')) {
            return `// ${context.instruction}`;
        }
        
        if (instruction.includes('todo')) {
            return `// TODO: ${context.instruction}`;
        }
        
        if (instruction.includes('error handling')) {
            return this.generateErrorHandlingBlock();
        }
        
        if (instruction.includes('validation')) {
            return this.generateValidationCode();
        }
        
        return `// Generated code for: ${context.instruction}`;
    }

    private generateFunctionTemplate(instruction: string): string {
        const functionName = this.extractFunctionName(instruction) || 'newFunction';
        
        return `function ${functionName}() {
    // TODO: Implement ${instruction}
    
}`;
    }

    private generateClassTemplate(instruction: string): string {
        const className = this.extractClassName(instruction) || 'NewClass';
        
        return `class ${className} {
    constructor() {
        // TODO: Implement ${instruction}
    }
}`;
    }

    private generateErrorHandlingBlock(): string {
        return `try {
    // Your code here
} catch (error) {
    console.error('An error occurred:', error);
    // Handle the error appropriately
    throw error; // Re-throw if needed
}`;
    }

    private generateValidationCode(): string {
        return `// Input validation
if (!input || typeof input !== 'string') {
    throw new Error('Invalid input: expected non-empty string');
}`;
    }

    private extractFunctionName(instruction: string): string | null {
        const match = instruction.match(/function\s+(\w+)/i);
        return match ? match[1] : null;
    }

    private extractClassName(instruction: string): string | null {
        const match = instruction.match(/class\s+(\w+)/i);
        return match ? match[1] : null;
    }

    private extractSearchTerms(instruction: string): { search: string; replace: string } {
        // Simple pattern extraction - in reality, this would be more sophisticated
        const patterns = [
            /replace\s+"([^"]+)"\s+with\s+"([^"]+)"/i,
            /change\s+"([^"]+)"\s+to\s+"([^"]+)"/i,
            /find\s+"([^"]+)"\s+replace\s+"([^"]+)"/i
        ];

        for (const pattern of patterns) {
            const match = instruction.match(pattern);
            if (match) {
                return { search: match[1], replace: match[2] };
            }
        }

        return { search: '', replace: '' };
    }

    private containsRegexPattern(text: string): boolean {
        const regexChars = /[.*+?^${}()|[\]\\]/;
        return regexChars.test(text);
    }

    private async generateRefactorOperations(context: EditContext): Promise<any[]> {
        // Enhanced refactoring operations based on instruction
        const instruction = context.instruction.toLowerCase();
        
        if (instruction.includes('extract method') || instruction.includes('extract function')) {
            return [{
                type: 'insert',
                position: context.cursorPosition,
                text: '// TODO: Extract method - refactoring required'
            }];
        }
        
        if (instruction.includes('rename')) {
            return [{
                type: 'search-replace',
                searchPattern: 'oldName', // This would be extracted from context
                replaceText: 'newName'
            }];
        }
        
        return [{
            type: 'insert',
            position: context.cursorPosition,
            text: `// Refactoring: ${context.instruction}`
        }];
    }

    /**
     * Get context information for better decision making
     */
    async getDocumentContext(editor: vscode.TextEditor, position: vscode.Position): Promise<string> {
        const document = editor.document;
        const lineCount = document.lineCount;
        
        // Get surrounding lines for context
        const startLine = Math.max(0, position.line - 5);
        const endLine = Math.min(lineCount - 1, position.line + 5);
        
        const range = new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).text.length);
        return document.getText(range);
    }

    /**
     * Analyze code complexity to determine approval requirements
     */
    analyzeComplexity(context: EditContext): {
        complexity: 'low' | 'medium' | 'high';
        requiresApproval: boolean;
        reasons: string[];
    } {
        const instruction = context.instruction.toLowerCase();
        const reasons: string[] = [];
        let complexity: 'low' | 'medium' | 'high' = 'low';
        let requiresApproval = false;

        // Check for complex operations
        if (instruction.includes('refactor') || instruction.includes('restructure')) {
            complexity = 'high';
            requiresApproval = true;
            reasons.push('Refactoring can have wide-reaching effects');
        }

        if (this.isDestructiveOperation(instruction)) {
            complexity = 'high';
            requiresApproval = true;
            reasons.push('Destructive operation detected');
        }

        if (instruction.includes('database') || instruction.includes('api')) {
            complexity = 'medium';
            requiresApproval = true;
            reasons.push('External system interaction detected');
        }

        if (context.selectedText && context.selectedText.length > 1000) {
            complexity = 'medium';
            requiresApproval = true;
            reasons.push('Large code block selected');
        }

        return { complexity, requiresApproval, reasons };
    }
}
