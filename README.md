# Cursor-Style AI Agent with Human-in-the-Loop (HIL) & Planning

A sophisticated VS Code extension that provides AI-powered code editing capabilities with human approval workflows and intelligent task planning, similar to Cursor's agent functionality.

## 🎯 **NEW: Day 6 Terminal Integration & Advanced Features**

**📋 For complete terminal integration documentation, see:** [`README_TERMINAL_INTEGRATION.md`](./README_TERMINAL_INTEGRATION.md)

### **Latest Enhancements**
- 🖥️ **Terminal API Integration** - Smart command execution with safety analysis
- 🧪 **Code Evaluation Engine** - Multi-language test runners with intelligent analysis
- 🔧 **Error Recovery System** - Automated error detection and recovery workflows
- 🔀 **Smart Workflow Logic** - Conditional LangGraph edges with dynamic adaptation

### **New Commands**
- `Ctrl+Shift+T` - **Run Terminal Command** - Execute commands with analysis
- `Ctrl+Shift+R` - **Execute Tests** - Run test suite with intelligent analysis
- **Analyze Code Quality** - Comprehensive code analysis with insights
- **Show Terminal History** - View command execution history
- **Open Error Recovery** - Access error recovery management

## Features

### 🤖 Smart Code Editing
- **Intelligent Code Analysis**: Understands context and suggests appropriate edits
- **Multiple Edit Strategies**: Replace, insert, search-replace, and refactor operations
- **Context-Aware Suggestions**: Generates code based on surrounding context and instruction intent

### 👤 Human-in-the-Loop (HIL) Workflows
- **Approval Gates**: Requests explicit approval before making file modifications
- **Visual Diff Viewer**: Side-by-side comparison of proposed changes
- **Approval Center**: Centralized interface for managing pending approvals
- **Destructive Operation Protection**: Extra confirmation for destructive operations

### 📋 Intelligent Task Planning
- **Complex Task Decomposition**: Breaks down complex requests into manageable steps
- **Interactive To-Do Lists**: Real-time progress tracking similar to Cursor's planning
- **Task Dependencies**: Manages task execution order and dependencies
- **Progress Monitoring**: Visual progress indicators and status updates

### 🔄 Execution Control
- **Pause & Resume**: Graceful interruption and resumption of workflows
- **Checkpoint System**: Saves progress for recovery from errors
- **Error Handling**: Comprehensive error recovery options
- **Background Execution**: Non-blocking task execution

## Commands

### Core Editing Commands
- `Cursor Agent: Smart Edit` (Ctrl+Shift+E) - AI-powered code editing with approval workflow
- `Cursor Agent: Semantic Search` (Ctrl+Shift+S) - Search code by meaning, not just text
- `Cursor Agent: Regex Search` - Advanced pattern-based search
- `Cursor Agent: Replace Text` - Replace selected text with approval
- `Cursor Agent: Insert at Cursor` - Insert code at cursor position

### Planning & HIL Commands
- `Cursor Agent: Create Task Plan` (Ctrl+Shift+P) - Create intelligent task plans
- `Cursor Agent: Show Plan Progress` - View active plan progress
- `Cursor Agent: Open Approval Center` (Ctrl+Shift+A) - Manage pending approvals
- `Cursor Agent: Pause Current Execution` - Pause active task execution
- `Cursor Agent: Resume Execution` - Resume paused tasks

### Utility Commands
- `Cursor Agent: Show Edit History` - View detailed edit history
- `Cursor Agent: Show Task Details` - View detailed task information
- `Cursor Agent: Show Approval Details` - View approval request details

## User Interface

### Tree Views
1. **Task Planning Panel**: Shows active plan progress with task status indicators
2. **Pending Approvals Panel**: Displays operations awaiting user approval

### Webview Panels
1. **Approval Center**: Comprehensive approval management interface
2. **Diff Viewer**: Side-by-side code comparison for proposed changes
3. **Task Execution Monitor**: Real-time task execution progress
4. **Plan Details Viewer**: Detailed task breakdown and timeline

## Configuration

The extension provides several configuration options in VS Code settings:

```json
{
  "cursor-agent.enableLogging": true,
  "cursor-agent.maxHistoryEntries": 100,
  "cursor-agent.requireApprovalForFileChanges": true,
  "cursor-agent.requireApprovalForDestructiveOps": true,
  "cursor-agent.autoSaveApprovedChanges": false,
  "cursor-agent.showDiffPreview": true
}
```

### Configuration Options
- **enableLogging**: Enable detailed logging for debugging
- **maxHistoryEntries**: Maximum number of edit history entries to keep
- **requireApprovalForFileChanges**: Require approval before making any file modifications
- **requireApprovalForDestructiveOps**: Require approval for destructive operations (delete, remove, etc.)
- **autoSaveApprovedChanges**: Automatically save files after approved changes
- **showDiffPreview**: Show diff preview in approval dialogs

## Workflow Examples

### 1. Smart Edit with Approval
1. Select code or place cursor
2. Run `Cursor Agent: Smart Edit`
3. Enter instruction: "Add error handling to this function"
4. Review the proposed changes in the diff viewer
5. Approve or reject the changes
6. Changes are applied upon approval

### 2. Complex Task Planning
1. Run `Cursor Agent: Create Task Plan`
2. Enter complex instruction: "Refactor the authentication system for better security"
3. Review the generated task breakdown
4. Approve the plan or request modifications
5. Monitor progress in the Task Planning panel
6. Approve individual tasks as they execute

### 3. Approval Management
1. Multiple operations create approval requests
2. Open `Cursor Agent: Approval Center`
3. Review all pending approvals in one interface
4. View detailed diffs for each operation
5. Batch approve/reject operations
6. Track approval history

## Architecture

### Core Components
- **CodeEditingManager**: Handles all code modification operations with approval workflows
- **TaskPlanningManager**: Manages task decomposition, planning, and execution
- **ApprovalManager**: Coordinates human approval workflows
- **HILLangGraphAgent**: Orchestrates the complete HIL workflow with LangGraph

### UI Components
- **DiffViewer**: Advanced diff visualization with side-by-side comparison
- **PlanProgressProvider**: Tree view provider for task progress
- **ApprovalCenterProvider**: Tree view provider for approval management

### Integration Points
- **LangGraph Integration**: Uses LangGraph for workflow orchestration
- **VS Code API**: Deep integration with VS Code's editing and UI capabilities
- **Language Services**: Leverages VS Code's language services for context

## Development

### Prerequisites
- Node.js 16.x or later
- TypeScript 4.9+
- VS Code 1.74.0 or later

### Building
```bash
npm install
npm run compile
```

### Running
Press F5 in VS Code to launch the extension in a new Extension Development Host window.

### Testing
```bash
npm test
```

## Technical Features

### Approval System
- **Non-blocking UI**: Approvals don't block VS Code interface
- **Contextual Information**: Rich context about each operation
- **Batch Operations**: Efficient handling of multiple related changes
- **Timeout Handling**: Automatic cleanup of expired approval requests

### Task Planning
- **Intelligent Decomposition**: AI-powered task breakdown based on instruction analysis
- **Dependency Management**: Automatic task ordering based on dependencies
- **Progress Tracking**: Real-time progress updates with detailed metrics
- **Recovery System**: Robust error handling with checkpoint recovery

### Performance
- **Lazy Loading**: UI components load on demand
- **Background Processing**: Non-blocking operation execution
- **Memory Management**: Efficient cleanup of completed operations
- **Caching**: Smart caching of analysis results and context

## Security Considerations

- **User Approval Required**: No automatic code modifications without explicit approval
- **Destructive Operation Protection**: Extra safeguards for potentially harmful operations
- **Audit Trail**: Complete history of all operations and approvals
- **Sandboxed Execution**: Safe execution environment for code analysis

## Future Enhancements

- **AI Model Integration**: Integration with advanced language models
- **Team Collaboration**: Multi-user approval workflows
- **Custom Rules Engine**: User-defined approval rules and policies
- **Version Control Integration**: Git-aware operations and conflict resolution
- **Language-Specific Features**: Enhanced support for different programming languages

## Troubleshooting

### Common Issues

1. **No Approval Dialogs Appearing**
   - Check that `requireApprovalForFileChanges` is enabled
   - Ensure the operation requires approval (destructive or configured operations)

2. **Task Plans Not Executing**
   - Verify the plan is in 'active' status
   - Check for paused execution in the Task Planning panel

3. **Diff Viewer Not Showing**
   - Ensure `showDiffPreview` is enabled in settings
   - Check that the operation has content changes to display

### Debug Information
Enable logging in settings and check the VS Code Output panel for detailed debug information.

## Contributing

This extension is part of a learning project demonstrating advanced VS Code extension development with HIL workflows and intelligent planning capabilities.

## License

MIT License - See LICENSE file for details.

---

**Note**: This extension is designed for educational and demonstration purposes, showcasing advanced VS Code extension architecture with human-in-the-loop workflows and intelligent task planning.
