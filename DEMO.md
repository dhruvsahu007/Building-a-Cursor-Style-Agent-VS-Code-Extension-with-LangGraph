# HIL & Planning Extension Demo

## Demo Scenarios

### Scenario 1: Smart Edit with Approval
1. **File**: `demo.js`
2. **Instruction**: "Add error handling to this function"
3. **Expected Flow**:
   - Agent analyzes the function
   - Proposes try-catch wrapper
   - Shows diff preview
   - Requests user approval
   - Applies changes upon approval

### Scenario 2: Complex Task Planning
1. **Instruction**: "Refactor this authentication system for better security"
2. **Expected Plan**:
   - Task 1: Analyze current security vulnerabilities
   - Task 2: Plan security improvements
   - Task 3: Implement input validation
   - Task 4: Add password hashing
   - Task 5: Implement session management
   - Task 6: Add audit logging
   - Task 7: Test security improvements

### Scenario 3: Destructive Operation with Extra Protection
1. **Instruction**: "Remove all deprecated functions"
2. **Expected Flow**:
   - Agent identifies deprecated functions
   - Shows warning about destructive operation
   - Requires explicit confirmation
   - Shows detailed diff of deletions
   - Requests approval with warning indicators

## Sample Code for Testing

```javascript
// demo.js - Sample code for testing smart edits
function authenticateUser(username, password) {
    // Basic authentication function
    const user = users.find(u => u.username === username);
    if (user && user.password === password) {
        return { success: true, user: user };
    }
    return { success: false };
}

// Deprecated function - for testing removal
function oldAuthMethod(user, pass) {
    // This function is deprecated
    return user === 'admin' && pass === 'password';
}

class UserManager {
    constructor() {
        this.users = [];
    }
    
    addUser(user) {
        this.users.push(user);
    }
    
    // Method that could benefit from error handling
    deleteUser(userId) {
        const index = this.users.findIndex(u => u.id === userId);
        this.users.splice(index, 1);
    }
}
```

## Demo Instructions

### Demo 1: Basic Smart Edit
1. Open the demo.js file
2. Place cursor inside the `authenticateUser` function
3. Press Ctrl+Shift+E (Smart Edit)
4. Enter: "Add input validation and error handling"
5. Review the proposed changes in the diff viewer
6. Approve the changes

### Demo 2: Create a Task Plan
1. Press Ctrl+Shift+P (Create Task Plan)
2. Enter: "Improve the security of this authentication system"
3. Review the generated task plan
4. Start execution and monitor progress
5. Approve individual tasks as they execute

### Demo 3: Approval Center
1. Make several edit requests without immediately approving
2. Press Ctrl+Shift+A (Open Approval Center)
3. Review all pending approvals
4. Use batch approve/reject functionality
5. View approval history

### Demo 4: Destructive Operation
1. Select the `oldAuthMethod` function
2. Press Ctrl+Shift+E
3. Enter: "Remove this deprecated function"
4. Notice the destructive operation warning
5. Review the deletion in diff viewer
6. Confirm the destructive operation

### Demo 5: Complex Refactoring
1. Select the entire `UserManager` class
2. Press Ctrl+Shift+E
3. Enter: "Refactor this class to use async/await and add comprehensive error handling"
4. Review the generated task plan
5. Monitor step-by-step execution
6. Pause and resume execution to demonstrate control

## Expected Outcomes

### Smart Edit Results
- **Input Validation Added**: Null checks and type validation
- **Error Handling**: Try-catch blocks with meaningful error messages
- **Logging**: Console logs for debugging and monitoring
- **Comments**: Explanatory comments for complex logic

### Task Planning Results
- **Logical Breakdown**: Complex tasks split into manageable steps
- **Dependency Awareness**: Tasks ordered correctly based on dependencies
- **Progress Tracking**: Real-time updates on task completion
- **Approval Gates**: Human approval required for critical steps

### Approval Workflow Results
- **Visual Diffs**: Clear before/after comparisons
- **Contextual Information**: File names, operation types, timestamps
- **Approval History**: Complete audit trail of all decisions
- **Batch Operations**: Efficient handling of multiple requests

## Testing Checklist

### Basic Functionality
- [ ] Smart edit with simple instructions
- [ ] Semantic search finds relevant code
- [ ] Regex search works with patterns
- [ ] Text replacement with approval
- [ ] Insert at cursor functionality

### HIL Features
- [ ] Approval dialogs appear for file changes
- [ ] Diff viewer shows accurate comparisons
- [ ] Approval center lists pending requests
- [ ] Destructive operations show warnings
- [ ] Approval history is maintained

### Planning Features
- [ ] Task plans are created from instructions
- [ ] Tasks execute in correct order
- [ ] Progress is tracked accurately
- [ ] Execution can be paused and resumed
- [ ] Errors are handled gracefully

### UI Components
- [ ] Tree views update correctly
- [ ] Webview panels display properly
- [ ] Commands are available in palette
- [ ] Keyboard shortcuts work
- [ ] Context menus appear in editor

### Configuration
- [ ] Settings are respected
- [ ] Approval requirements work
- [ ] Auto-save functions properly
- [ ] Logging outputs debug info
- [ ] History limits are enforced

## Performance Tests

### Load Testing
1. Create 50+ approval requests simultaneously
2. Verify UI remains responsive
3. Check memory usage stays reasonable
4. Ensure all requests are processed

### Large File Testing
1. Open file with 1000+ lines
2. Perform complex refactoring operations
3. Verify diff viewer handles large changes
4. Test task planning with extensive modifications

### Error Recovery Testing
1. Simulate network interruptions during execution
2. Force unexpected errors in task execution
3. Test checkpoint recovery functionality
4. Verify data persistence across sessions

## Troubleshooting Demo Issues

### Approval Dialogs Not Appearing
- Check `requireApprovalForFileChanges` setting
- Verify operation type requires approval
- Look for VS Code notification permission issues

### Task Plans Not Creating
- Ensure instruction is descriptive enough
- Check console for parsing errors
- Verify LangGraph integration is working

### Diff Viewer Issues
- Confirm content has actual changes
- Check webview panel permissions
- Verify HTML generation is correct

### Performance Problems
- Monitor memory usage in Task Manager
- Check for infinite loops in event handlers
- Profile TypeScript compilation time

## Advanced Demo Scenarios

### Multi-File Refactoring
1. Create a project with multiple related files
2. Request refactoring that spans multiple files
3. Show how approval system handles file operations
4. Demonstrate cross-file dependency tracking

### Team Collaboration Simulation
1. Create approval requests as different "users"
2. Show approval history and audit trails
3. Demonstrate approval delegation features
4. Test concurrent approval workflows

### Integration with Version Control
1. Make changes through the extension
2. Show how changes appear in Git
3. Demonstrate conflict resolution workflows
4. Test approval system with uncommitted changes

## Success Metrics

### User Experience
- Approval process is intuitive and quick
- Diff viewer clearly shows changes
- Task progress is easy to understand
- Error messages are helpful and actionable

### Technical Performance
- Extension loads quickly
- Operations complete in reasonable time
- Memory usage remains stable
- No blocking of VS Code UI

### Functionality Coverage
- All command work as expected
- HIL workflows function correctly
- Planning system creates logical plans
- Approval system prevents unwanted changes

This demo guide provides comprehensive coverage of all extension features and ensures proper testing of the HIL & Planning capabilities.
