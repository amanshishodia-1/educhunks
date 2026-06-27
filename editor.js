const editor = document.getElementById('editor');
const toolbarBtns = document.querySelectorAll('.toolbar-btn');
const syncBadge = document.getElementById('sync-badge');

let isProcessingSync = false;
let skipNextInput = false;

// Custom Undo/Redo stack
let historyStack = [];
let historyIndex = -1;
const MAX_HISTORY = 50;

function saveState() {
    const currentHtml = editor.innerHTML;
    if (historyIndex >= 0 && historyStack[historyIndex].html === currentHtml) return;

    if (historyIndex < historyStack.length - 1) {
        historyStack = historyStack.slice(0, historyIndex + 1);
    }

    historyStack.push({ html: currentHtml });

    if (historyStack.length > MAX_HISTORY) {
        historyStack.shift();
    } else {
        historyIndex++;
    }
}

// Initial state
saveState();

function updateToolbarState() {
    toolbarBtns.forEach(btn => {
        const action = btn.dataset.action;
        if (document.queryCommandState(action)) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

function flashSyncBadge() {
    syncBadge.classList.add('flash');
    setTimeout(() => {
        syncBadge.classList.remove('flash');
    }, 500);
}

// Cursor preservation utils for ranges
function getSelectionCharacterOffsetsWithin(element) {
    let start = 0;
    let end = 0;
    const doc = element.ownerDocument || element.document;
    const win = doc.defaultView || doc.parentWindow;
    let sel;
    if (typeof win.getSelection !== "undefined") {
        sel = win.getSelection();
        if (sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            const preCaretRange = range.cloneRange();
            preCaretRange.selectNodeContents(element);
            preCaretRange.setEnd(range.startContainer, range.startOffset);
            start = preCaretRange.toString().length;
            preCaretRange.setEnd(range.endContainer, range.endOffset);
            end = preCaretRange.toString().length;
        }
    }
    return { start, end };
}

function setSelectionCharacterOffsets(element, start, end) {
    let charIndex = 0, range = document.createRange();
    let nodeStack = [element], node, foundStart = false, stop = false;
    
    // Fallback if not found
    range.setStart(element, 0);
    range.setEnd(element, 0);

    while (!stop && (node = nodeStack.pop())) {
        if (node.nodeType === 3) {
            const nextCharIndex = charIndex + node.length;
            if (!foundStart && start >= charIndex && start <= nextCharIndex) {
                range.setStart(node, start - charIndex);
                foundStart = true;
            }
            if (foundStart && end >= charIndex && end <= nextCharIndex) {
                range.setEnd(node, end - charIndex);
                stop = true;
            }
            charIndex = nextCharIndex;
        } else {
            let i = node.childNodes.length;
            while (i--) {
                nodeStack.push(node.childNodes[i]);
            }
        }
    }

    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
}

function sendSyncMessage(type, action = null) {
    if (isProcessingSync) return;
    
    const payload = {
        type: type,
        action: action,
        html: editor.innerHTML
    };
    
    window.parent.postMessage(payload, '*');
}

// Event Listeners for actions
toolbarBtns.forEach(btn => {
    btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const action = btn.dataset.action;
        document.execCommand(action, false, null);
        
        updateToolbarState();
        editor.focus();
        
        saveState();
        skipNextInput = true;
        sendSyncMessage('FORMAT_SYNC', action);
        setTimeout(() => skipNextInput = false, 0);
    });
});

editor.addEventListener('input', () => {
    if (isProcessingSync) return;
    if (skipNextInput) return;
    saveState();
    sendSyncMessage('INPUT_SYNC');
});

editor.addEventListener('keyup', updateToolbarState);
editor.addEventListener('mouseup', updateToolbarState);
editor.addEventListener('focus', updateToolbarState);

editor.addEventListener('keydown', (e) => {
    // Undo/Redo
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        
        let targetIndex = historyIndex;
        if (e.shiftKey) {
            targetIndex = Math.min(historyStack.length - 1, historyIndex + 1);
            if (targetIndex !== historyIndex) {
                historyIndex = targetIndex;
                editor.innerHTML = historyStack[historyIndex].html;
                sendSyncMessage('REDO_SYNC');
            }
        } else {
            targetIndex = Math.max(0, historyIndex - 1);
            if (targetIndex !== historyIndex) {
                historyIndex = targetIndex;
                editor.innerHTML = historyStack[historyIndex].html;
                sendSyncMessage('UNDO_SYNC');
            }
        }
        return;
    }
    
    // Keyboard shortcuts for formatting
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'i' || e.key === 'u')) {
        e.preventDefault();
        let action = '';
        if (e.key === 'b') action = 'bold';
        else if (e.key === 'i') action = 'italic';
        else if (e.key === 'u') action = 'underline'; // Added underline support for fun
        
        document.execCommand(action, false, null);
        updateToolbarState();
        saveState();
        
        skipNextInput = true;
        sendSyncMessage('FORMAT_SYNC', action);
        setTimeout(() => skipNextInput = false, 0);
    }
});

// Listen for messages from host
window.addEventListener('message', (event) => {
    // Validate origin
    const expectedOrigin = window.location.origin;
    if (event.origin !== expectedOrigin && event.origin !== 'null' && event.origin !== '') {
        return;
    }
    
    const payload = event.data;
    if (!payload || !payload.type) return;
    
    if (payload.type.endsWith('_SYNC')) {
        isProcessingSync = true;
        flashSyncBadge();
        
        // Preserve cursor position
        let selectionOffsets = null;
        if (document.activeElement === editor) {
            selectionOffsets = getSelectionCharacterOffsetsWithin(editor);
        }
        
        // Update HTML
        editor.innerHTML = payload.html;
        
        // Update local history
        if (historyIndex < 0 || historyStack[historyIndex].html !== payload.html) {
             historyStack = historyStack.slice(0, historyIndex + 1);
             historyStack.push({ html: payload.html });
             if (historyStack.length > MAX_HISTORY) historyStack.shift();
             else historyIndex++;
        }
        
        // Restore cursor position
        if (selectionOffsets !== null) {
            setSelectionCharacterOffsets(editor, selectionOffsets.start, selectionOffsets.end);
        }
        
        updateToolbarState();
        isProcessingSync = false;
    }
});
