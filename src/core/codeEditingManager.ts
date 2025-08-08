import * as vscode from 'vscode';
import { EditHistoryManager, EditHistoryEntry } from './editHistoryManager';
import { ApprovalManager } from '../hil/approvalManager';
import { DiffViewer } from '../ui/diffViewer';

export interface EditOperation {
    type: 'replace' | 'insert' | 'delete';
    position: vscode.Position | vscode.Range;
    text: string;
    description: string;
    requiresApproval?: boolean;
    isDestructive?: boolean;
}

export interface PendingEdit {
    id: string;
    operation: EditOperation;
    editor: vscode.TextEditor;
    timestamp: Date;
    status: 'pending' | 'approved' | 'rejected';
    originalContent?: string;
    proposedContent?: string;
}

export class CodeEditingManager {
    private editHistoryManager: EditHistoryManager;
    private approvalManager: ApprovalManager;
    private diffViewer: DiffViewer;
    private pendingEdits: Map<string, PendingEdit> = new Map();

    constructor(editHistoryManager: EditHistoryManager, approvalManager: ApprovalManager) {
        this.editHistoryManager = editHistoryManager;
        this.approvalManager = approvalManager;
        this.diffViewer = new DiffViewer();
    }

    /**
     * Replace text with approval workflow
     */
    async replaceText(
        editor: vscode.TextEditor,
        range: vscode.Range,
        newText: string,
        description?: string,
        requiresApproval: boolean = true
    ): Promise<boolean> {
        const operation: EditOperation = {
            type: 'replace',
            position: range,
            text: newText,
            description: description || `Replace text at line ${range.start.line + 1}`,
            requiresApproval,
            isDestructive: false
        };

        return this.executeWithApproval(editor, operation);
    }

    /**
     * Insert code at cursor position with approval
     */
    async insertAtCursor(
        editor: vscode.TextEditor,
        text: string,
        description?: string,
        requiresApproval: boolean = true
    ): Promise<boolean> {
        const position = editor.selection.active;
        const operation: EditOperation = {
            type: 'insert',
            position,
            text,
            description: description || `Insert text at line ${position.line + 1}`,
            requiresApproval,
            isDestructive: false
        };

        return this.executeWithApproval(editor, operation);
    }

    /**
     * Delete text with approval (always requires approval as it's destructive)
     */
    async deleteText(
        editor: vscode.TextEditor,
        range: vscode.Range,
        description?: string
    ): Promise<boolean> {
        const operation: EditOperation = {
            type: 'delete',
            position: range,
            text: '',
            description: description || `Delete text at line ${range.start.line + 1}`,
            requiresApproval: true,
            isDestructive: true
        };

        return this.executeWithApproval(editor, operation);
    }

    /**
     * Execute operation with approval workflow
     */
    private async executeWithApproval(
        editor: vscode.TextEditor,
        operation: EditOperation
    ): Promise<boolean> {
        const config = vscode.workspace.getConfiguration('cursor-agent');
        const requireApproval = operation.requiresApproval && (
            config.get('requireApprovalForFileChanges') ||
            (operation.isDestructive && config.get('requireApprovalForDestructiveOps'))
        );

        if (!requireApproval) {
            return this.executeOperation(editor, operation);
        }

        // Create pending edit
        const pendingEdit: PendingEdit = {
            id: this.generateEditId(),
            operation,
            editor,
            timestamp: new Date(),
            status: 'pending'
        };

        // Generate diff preview
        await this.generateDiffPreview(pendingEdit);

        // Store pending edit
        this.pendingEdits.set(pendingEdit.id, pendingEdit);

        // Request approval
        const approved = await this.approvalManager.requestApproval(pendingEdit);

        if (approved) {
            pendingEdit.status = 'approved';
            const success = await this.executeOperation(editor, operation);
            this.pendingEdits.delete(pendingEdit.id);
            return success;
        } else {
            pendingEdit.status = 'rejected';
            this.pendingEdits.delete(pendingEdit.id);
            vscode.window.showInformationMessage('Operation rejected by user');
            return false;
        }
    }

    /**
     * Execute the actual operation without approval
     */
    private async executeOperation(
        editor: vscode.TextEditor,
        operation: EditOperation
    ): Promise<boolean> {
        try {
            const edit = new vscode.WorkspaceEdit();
            let oldText = '';

            switch (operation.type) {
                case 'replace':
                    if (operation.position instanceof vscode.Range) {
                        oldText = editor.document.getText(operation.position);
                        edit.replace(editor.document.uri, operation.position, operation.text);
                    }
                    break;
                case 'insert':
                    if (operation.position instanceof vscode.Position) {
                        edit.insert(editor.document.uri, operation.position, operation.text);
                    }
                    break;
                case 'delete':
                    if (operation.position instanceof vscode.Range) {
                        oldText = editor.document.getText(operation.position);
                        edit.delete(editor.document.uri, operation.position);
                    }
                    break;
            }

            const success = await vscode.workspace.applyEdit(edit);

            if (success) {
                // Record in history
                const historyEntry: EditHistoryEntry = {
                    operation: operation.type,
                    fileName: editor.document.fileName,
                    timestamp: new Date(),
                    description: operation.description,
                    oldText,
                    newText: operation.text,
                    position: operation.position
                };

                this.editHistoryManager.addEntry(historyEntry);

                // Auto-save if configured
                const config = vscode.workspace.getConfiguration('cursor-agent');
                if (config.get('autoSaveApprovedChanges')) {
                    await editor.document.save();
                }

                vscode.window.showInformationMessage('Operation completed successfully');
            }

            return success;
        } catch (error) {
            vscode.window.showErrorMessage(`Operation failed: ${error}`);
            return false;
        }
    }

    /**
     * Apply multiple edits as a batch operation with approval
     */
    async applyBatchEdits(
        editor: vscode.TextEditor,
        operations: EditOperation[],
        description?: string
    ): Promise<boolean> {
        const batchOperation: EditOperation = {
            type: 'replace', // Placeholder for batch
            position: new vscode.Position(0, 0),
            text: '',
            description: description || `Batch edit: ${operations.length} operations`,
            requiresApproval: true,
            isDestructive: operations.some(op => op.isDestructive)
        };

        // Create pending edit for batch
        const pendingEdit: PendingEdit = {
            id: this.generateEditId(),
            operation: batchOperation,
            editor,
            timestamp: new Date(),
            status: 'pending'
        };

        // Generate combined diff preview
        await this.generateBatchDiffPreview(pendingEdit, operations);

        // Store pending edit
        this.pendingEdits.set(pendingEdit.id, pendingEdit);

        // Request approval
        const approved = await this.approvalManager.requestApproval(pendingEdit);

        if (approved) {
            return this.executeBatchOperations(editor, operations, description);
        } else {
            this.pendingEdits.delete(pendingEdit.id);
            vscode.window.showInformationMessage('Batch operation rejected by user');
            return false;
        }
    }

    /**
     * Execute batch operations without approval
     */
    private async executeBatchOperations(
        editor: vscode.TextEditor,
        operations: EditOperation[],
        description?: string
    ): Promise<boolean> {
        try {
            const edit = new vscode.WorkspaceEdit();

            for (const operation of operations) {
                switch (operation.type) {
                    case 'replace':
                        if (operation.position instanceof vscode.Range) {
                            edit.replace(editor.document.uri, operation.position, operation.text);
                        }
                        break;
                    case 'insert':
                        if (operation.position instanceof vscode.Position) {
                            edit.insert(editor.document.uri, operation.position, operation.text);
                        }
                        break;
                    case 'delete':
                        if (operation.position instanceof vscode.Range) {
                            edit.delete(editor.document.uri, operation.position);
                        }
                        break;
                }
            }

            const success = await vscode.workspace.applyEdit(edit);

            if (success) {
                // Record batch operation in history
                const historyEntry: EditHistoryEntry = {
                    operation: 'batch',
                    fileName: editor.document.fileName,
                    timestamp: new Date(),
                    description: description || `Batch edit: ${operations.length} operations`
                };

                this.editHistoryManager.addEntry(historyEntry);

                vscode.window.showInformationMessage(`Applied ${operations.length} edits successfully`);
            }

            return success;
        } catch (error) {
            vscode.window.showErrorMessage(`Batch edit failed: ${error}`);
            return false;
        }
    }

    /**
     * Generate diff preview for single operation
     */
    private async generateDiffPreview(pendingEdit: PendingEdit): Promise<void> {
        const { editor, operation } = pendingEdit;
        const document = editor.document;
        
        let originalContent = '';
        let proposedContent = '';

        switch (operation.type) {
            case 'replace':
                if (operation.position instanceof vscode.Range) {
                    originalContent = document.getText(operation.position);
                    proposedContent = operation.text;
                }
                break;
            case 'insert':
                originalContent = '';
                proposedContent = operation.text;
                break;
            case 'delete':
                if (operation.position instanceof vscode.Range) {
                    originalContent = document.getText(operation.position);
                    proposedContent = '';
                }
                break;
        }

        pendingEdit.originalContent = originalContent;
        pendingEdit.proposedContent = proposedContent;
    }

    /**
     * Generate diff preview for batch operations
     */
    private async generateBatchDiffPreview(
        pendingEdit: PendingEdit,
        operations: EditOperation[]
    ): Promise<void> {
        const { editor } = pendingEdit;
        const document = editor.document;
        
        // For batch operations, show a summary of all changes
        let originalContent = 'BATCH OPERATION SUMMARY:\n\n';
        let proposedContent = 'PROPOSED CHANGES:\n\n';

        operations.forEach((op, index) => {
            originalContent += `${index + 1}. ${op.description}\n`;
            proposedContent += `${index + 1}. ${op.description} -> ${op.type}: "${op.text.substring(0, 50)}..."\n`;
        });

        pendingEdit.originalContent = originalContent;
        pendingEdit.proposedContent = proposedContent;
    }

    /**
     * Get pending edits
     */
    getPendingEdits(): PendingEdit[] {
        return Array.from(this.pendingEdits.values());
    }

    /**
     * Generate unique edit ID
     */
    private generateEditId(): string {
        return `edit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Search and replace with approval
     */
    async searchAndReplace(
        editor: vscode.TextEditor,
        searchPattern: string,
        replaceText: string,
        useRegex: boolean = false
    ): Promise<number> {
        try {
            const document = editor.document;
            const text = document.getText();
            
            let pattern: RegExp;
            if (useRegex) {
                pattern = new RegExp(searchPattern, 'g');
            } else {
                pattern = new RegExp(searchPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
            }
            
            const matches = [...text.matchAll(pattern)];
            
            if (matches.length === 0) {
                vscode.window.showInformationMessage('No matches found');
                return 0;
            }

            // Create batch operations for all replacements
            const operations: EditOperation[] = [];
            
            for (const match of matches) {
                if (match.index !== undefined) {
                    const startPos = document.positionAt(match.index);
                    const endPos = document.positionAt(match.index + match[0].length);
                    const range = new vscode.Range(startPos, endPos);
                    
                    operations.push({
                        type: 'replace',
                        position: range,
                        text: replaceText,
                        description: `Replace "${match[0]}" with "${replaceText}" at line ${startPos.line + 1}`,
                        requiresApproval: true,
                        isDestructive: false
                    });
                }
            }

            const success = await this.applyBatchEdits(
                editor,
                operations,
                `Search and replace: ${matches.length} occurrences of "${searchPattern}"`
            );

            return success ? operations.length : 0;
        } catch (error) {
            vscode.window.showErrorMessage(`Search and replace failed: ${error}`);
            return 0;
        }
    }

    /**
     * Insert text at specific line with approval
     */
    async insertAtLine(
        editor: vscode.TextEditor,
        lineNumber: number,
        text: string,
        description?: string
    ): Promise<boolean> {
        const position = new vscode.Position(lineNumber, 0);
        const textToInsert = text.endsWith('\n') ? text : text + '\n';
        
        const operation: EditOperation = {
            type: 'insert',
            position,
            text: textToInsert,
            description: description || `Insert text at line ${lineNumber + 1}`,
            requiresApproval: true,
            isDestructive: false
        };

        return this.executeWithApproval(editor, operation);
    }
}
