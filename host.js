const frameA = document.getElementById('frame-a');
const frameB = document.getElementById('frame-b');
const indicatorA = document.getElementById('indicator-a');
const indicatorB = document.getElementById('indicator-b');
const actionLog = document.getElementById('action-log');

function addLog(source, type, action) {
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    const time = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 });
    
    entry.innerHTML = `
        <span class="log-time">[${time}]</span>
        <span class="log-source">${source}</span> &rarr; 
        <span class="log-type">${type}</span>
        ${action ? ` (Action: <strong>${action}</strong>)` : ''}
    `;
    
    actionLog.prepend(entry);
    
    if (actionLog.children.length > 50) {
        actionLog.removeChild(actionLog.lastChild);
    }
}

function flashIndicator(indicator) {
    indicator.classList.add('active');
    setTimeout(() => {
        indicator.classList.remove('active');
    }, 300);
}

window.addEventListener('message', (event) => {
    // Basic origin validation - in production check event.origin
    const expectedOrigin = window.location.origin;
    if (event.origin !== expectedOrigin && event.origin !== 'null' && event.origin !== '') {
        console.warn('Blocked message from unknown origin:', event.origin);
        return;
    }
    
    const sourceFrame = event.source === frameA.contentWindow ? 'Frame A' : 
                        event.source === frameB.contentWindow ? 'Frame B' : 'Unknown';
                        
    if (sourceFrame === 'Unknown') return;

    const payload = event.data;
    
    if (payload && payload.type) {
        addLog(sourceFrame, payload.type, payload.action);
        
        // Relay to the other frame
        if (sourceFrame === 'Frame A') {
            flashIndicator(indicatorA);
            frameB.contentWindow.postMessage(payload, '*');
        } else {
            flashIndicator(indicatorB);
            frameA.contentWindow.postMessage(payload, '*');
        }
    }
});
