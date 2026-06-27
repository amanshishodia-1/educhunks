import React, { useEffect, useRef, useState } from 'react';

const Editor = () => {
  const editorRef = useRef(null);
  const [activeFormats, setActiveFormats] = useState({ bold: false, italic: false, strikeThrough: false });
  const [syncFlash, setSyncFlash] = useState(false);

  const historyStack = useRef([]);
  const historyIndex = useRef(-1);
  const MAX_HISTORY = 50;
  
  const isProcessingSync = useRef(false);
  const skipNextInput = useRef(false);

  const saveState = () => {
    if (!editorRef.current) return;
    const currentHtml = editorRef.current.innerHTML;
    
    if (historyIndex.current >= 0 && historyStack.current[historyIndex.current].html === currentHtml) return;

    if (historyIndex.current < historyStack.current.length - 1) {
      historyStack.current = historyStack.current.slice(0, historyIndex.current + 1);
    }

    historyStack.current.push({ html: currentHtml });

    if (historyStack.current.length > MAX_HISTORY) {
      historyStack.current.shift();
    } else {
      historyIndex.current++;
    }
  };

  useEffect(() => {
    // Initial save
    saveState();
  }, []);

  const updateToolbarState = () => {
    setActiveFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      strikeThrough: document.queryCommandState('strikeThrough'),
    });
  };

  const flashSyncBadge = () => {
    setSyncFlash(true);
    setTimeout(() => {
      setSyncFlash(false);
    }, 500);
  };

  const getSelectionCharacterOffsetsWithin = (element) => {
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
  };

  const setSelectionCharacterOffsets = (element, start, end) => {
    let charIndex = 0, range = document.createRange();
    let nodeStack = [element], node, foundStart = false, stop = false;
    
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
  };

  const sendSyncMessage = (type, action = null) => {
    if (isProcessingSync.current || !editorRef.current) return;
    
    const payload = {
        type: type,
        action: action,
        html: editorRef.current.innerHTML
    };
    
    window.parent.postMessage(payload, '*');
  };

  const handleFormat = (e, action) => {
    e.preventDefault();
    document.execCommand(action, false, null);
    
    updateToolbarState();
    if (editorRef.current) editorRef.current.focus();
    
    saveState();
    skipNextInput.current = true;
    sendSyncMessage('FORMAT_SYNC', action);
    setTimeout(() => skipNextInput.current = false, 0);
  };

  const handleInput = () => {
    if (isProcessingSync.current) return;
    if (skipNextInput.current) return;
    saveState();
    sendSyncMessage('INPUT_SYNC');
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        
        let targetIndex = historyIndex.current;
        if (e.shiftKey) {
            targetIndex = Math.min(historyStack.current.length - 1, historyIndex.current + 1);
            if (targetIndex !== historyIndex.current) {
                historyIndex.current = targetIndex;
                editorRef.current.innerHTML = historyStack.current[historyIndex.current].html;
                sendSyncMessage('REDO_SYNC');
            }
        } else {
            targetIndex = Math.max(0, historyIndex.current - 1);
            if (targetIndex !== historyIndex.current) {
                historyIndex.current = targetIndex;
                editorRef.current.innerHTML = historyStack.current[historyIndex.current].html;
                sendSyncMessage('UNDO_SYNC');
            }
        }
        return;
    }
    
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'i' || e.key === 'u')) {
        e.preventDefault();
        let action = '';
        if (e.key === 'b') action = 'bold';
        else if (e.key === 'i') action = 'italic';
        else if (e.key === 'u') action = 'underline'; 
        
        document.execCommand(action, false, null);
        updateToolbarState();
        saveState();
        
        skipNextInput.current = true;
        sendSyncMessage('FORMAT_SYNC', action);
        setTimeout(() => skipNextInput.current = false, 0);
    }
  };

  useEffect(() => {
    const handleMessage = (event) => {
      const expectedOrigin = window.location.origin;
      if (event.origin !== expectedOrigin && event.origin !== '') return;
      
      const payload = event.data;
      if (!payload || !payload.type) return;
      
      if (payload.type.endsWith('_SYNC')) {
          isProcessingSync.current = true;
          flashSyncBadge();
          
          let selectionOffsets = null;
          if (document.activeElement === editorRef.current) {
              selectionOffsets = getSelectionCharacterOffsetsWithin(editorRef.current);
          }
          
          if (editorRef.current) {
            editorRef.current.innerHTML = payload.html;
          }
          
          if (historyIndex.current < 0 || historyStack.current[historyIndex.current].html !== payload.html) {
               historyStack.current = historyStack.current.slice(0, historyIndex.current + 1);
               historyStack.current.push({ html: payload.html });
               if (historyStack.current.length > MAX_HISTORY) historyStack.current.shift();
               else historyIndex.current++;
          }
          
          if (selectionOffsets !== null && editorRef.current) {
              setSelectionCharacterOffsets(editorRef.current, selectionOffsets.start, selectionOffsets.end);
          }
          
          updateToolbarState();
          isProcessingSync.current = false;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  return (
    <div className="editor-body">
      <div className="editor-container">
        <div className="toolbar">
          <button 
            className={`toolbar-btn ${activeFormats.bold ? 'active' : ''}`}
            onMouseDown={(e) => handleFormat(e, 'bold')}
            title="Bold (Ctrl+B)">
              <span className="material-icons-round">format_bold</span>
          </button>
          <button 
            className={`toolbar-btn ${activeFormats.italic ? 'active' : ''}`}
            onMouseDown={(e) => handleFormat(e, 'italic')}
            title="Italic (Ctrl+I)">
              <span className="material-icons-round">format_italic</span>
          </button>
          <button 
            className={`toolbar-btn ${activeFormats.strikeThrough ? 'active' : ''}`}
            onMouseDown={(e) => handleFormat(e, 'strikeThrough')}
            title="Strikethrough">
              <span className="material-icons-round">format_strikethrough</span>
          </button>
          <div className={`sync-badge ${syncFlash ? 'flash' : ''}`}>Synced</div>
        </div>
        <div 
          ref={editorRef}
          className="content-editable" 
          contentEditable="true" 
          spellCheck="false"
          onInput={handleInput}
          onKeyUp={updateToolbarState}
          onMouseUp={updateToolbarState}
          onFocus={updateToolbarState}
          onKeyDown={handleKeyDown}
          suppressContentEditableWarning={true}
        >
          <p>The <strong>quick</strong> brown fox jumps over the lazy dog.</p>
        </div>
      </div>
    </div>
  );
};

export default Editor;
