"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EditHistoryManager = void 0;
const vscode = require("vscode");
class EditHistoryManager {
    constructor(context) {
        this.history = [];
        this.context = context;
        this.maxEntries = vscode.workspace.getConfiguration('cursor-agent').get('maxHistoryEntries', 100);
        this.loadHistory();
    }
    addEntry(entry) {
        this.history.unshift(entry);
        // Limit history size
        if (this.history.length > this.maxEntries) {
            this.history = this.history.slice(0, this.maxEntries);
        }
        this.saveHistory();
    }
    getHistory() {
        return [...this.history];
    }
    getHistoryForFile(fileName) {
        return this.history.filter(entry => entry.fileName === fileName);
    }
    clearHistory() {
        this.history = [];
        this.saveHistory();
    }
    loadHistory() {
        try {
            const savedHistory = this.context.globalState.get('editHistory', []);
            this.history = savedHistory.map(entry => ({
                ...entry,
                timestamp: new Date(entry.timestamp)
            }));
        }
        catch (error) {
            console.error('Failed to load edit history:', error);
            this.history = [];
        }
    }
    saveHistory() {
        try {
            this.context.globalState.update('editHistory', this.history);
        }
        catch (error) {
            console.error('Failed to save edit history:', error);
        }
    }
    exportHistory() {
        return JSON.stringify(this.history, null, 2);
    }
    importHistory(historyJson) {
        try {
            const imported = JSON.parse(historyJson);
            this.history = imported.map(entry => ({
                ...entry,
                timestamp: new Date(entry.timestamp)
            }));
            this.saveHistory();
            return true;
        }
        catch (error) {
            console.error('Failed to import history:', error);
            return false;
        }
    }
    getStats() {
        const stats = {
            totalEdits: this.history.length,
            editsByType: {},
            editsByFile: {}
        };
        for (const entry of this.history) {
            // Count by operation type
            stats.editsByType[entry.operation] = (stats.editsByType[entry.operation] || 0) + 1;
            // Count by file
            const fileName = entry.fileName.split(/[\\\/]/).pop() || entry.fileName;
            stats.editsByFile[fileName] = (stats.editsByFile[fileName] || 0) + 1;
        }
        return stats;
    }
}
exports.EditHistoryManager = EditHistoryManager;
//# sourceMappingURL=editHistoryManager.js.map