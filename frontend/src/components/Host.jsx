import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

// Connect to WebSocket server
const socket = io(API_URL);

const Host = () => {
  const frameARef = useRef(null);
  const frameBRef = useRef(null);
  const [logs, setLogs] = useState([]);
  const [indicatorA, setIndicatorA] = useState(false);
  const [indicatorB, setIndicatorB] = useState(false);
  
  // Advanced Feature: Typing Indicator
  const [typingStatus, setTypingStatus] = useState(null);

  // Advanced Feature: API Batching
  const logQueue = useRef([]);
  const BATCH_INTERVAL_MS = 2000; // Flush queue every 2 seconds

  useEffect(() => {
    // Fetch initial logs
    axios.get(`${API_URL}/api/logs`)
      .then(res => setLogs(res.data))
      .catch(err => console.error('Error fetching logs:', err));

    // Batch processor interval
    const batchInterval = setInterval(async () => {
      if (logQueue.current.length > 0) {
        const batch = [...logQueue.current];
        logQueue.current = []; // Clear queue
        
        try {
          await axios.post(`${API_URL}/api/logs`, batch);
        } catch (err) {
          console.error('Error saving batched logs:', err);
          // Put them back in queue if failed
          logQueue.current = [...batch, ...logQueue.current];
        }
      }
    }, BATCH_INTERVAL_MS);

    // Socket.io Listeners (Multiplayer Sync)
    socket.on('sync_update', (payload) => {
      // Received an update from ANOTHER browser tab via WebSocket
      // Relay it to both local frames
      frameARef.current?.contentWindow?.postMessage(payload, '*');
      frameBRef.current?.contentWindow?.postMessage(payload, '*');
      setIndicatorA(true);
      setIndicatorB(true);
      setTimeout(() => { setIndicatorA(false); setIndicatorB(false); }, 300);
      
      addLogToState({
        source: 'Remote Client',
        type: payload.type,
        action: payload.action || '',
        timestamp: new Date().toISOString()
      }, false); // Don't batch this to DB to avoid infinite loops across clients
    });

    let typingTimeout;
    socket.on('typing', (data) => {
      setTypingStatus(`${data.source} is typing...`);
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => setTypingStatus(null), 1000);
    });

    const handleMessage = (event) => {
      const expectedOrigin = window.location.origin;
      if (event.origin !== expectedOrigin && event.origin !== '') return;

      const frameAWindow = frameARef.current?.contentWindow;
      const frameBWindow = frameBRef.current?.contentWindow;

      const sourceFrame = event.source === frameAWindow ? 'Frame A' : 
                          event.source === frameBWindow ? 'Frame B' : 'Unknown';
                          
      if (sourceFrame === 'Unknown') return;

      const payload = event.data;
      
      if (payload && payload.type) {
        
        if (payload.type === 'INPUT_SYNC') {
            socket.emit('typing', { source: sourceFrame });
        }

        const newLog = {
          source: sourceFrame,
          type: payload.type,
          action: payload.action || '',
          timestamp: new Date().toISOString()
        };

        addLogToState(newLog, true);

        // Relay to the OTHER local frame
        if (sourceFrame === 'Frame A') {
          setIndicatorA(true);
          setTimeout(() => setIndicatorA(false), 300);
          frameBWindow?.postMessage(payload, '*');
        } else {
          setIndicatorB(true);
          setTimeout(() => setIndicatorB(false), 300);
          frameAWindow?.postMessage(payload, '*');
        }
        
        // Broadcast via WebSocket to other clients
        socket.emit('sync_update', payload);
      }
    };

    window.addEventListener('message', handleMessage);
    
    return () => {
      window.removeEventListener('message', handleMessage);
      clearInterval(batchInterval);
      socket.off('sync_update');
      socket.off('typing');
    };
  }, []);

  const addLogToState = (log, shouldBatchToDb) => {
    setLogs(prev => [log, ...prev].slice(0, 50));
    if (shouldBatchToDb) {
        logQueue.current.push(log);
    }
  };

  const formatTime = (isoString) => {
    const d = new Date(isoString);
    if (isNaN(d)) return '';
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    const s = d.getSeconds().toString().padStart(2, '0');
    const ms = d.getMilliseconds().toString().padStart(3, '0');
    return `${h}:${m}:${s}.${ms}`;
  };

  return (
    <div className="host-body">
      <div className="container">
        <header>
          <h1>Multiplayer Sync</h1>
          <p>Real-time MERN stack collaboration with WebSockets</p>
          <div style={{ height: '20px', color: '#10b981', fontSize: '0.9rem', fontStyle: 'italic', marginTop: '5px' }}>
            {typingStatus}
          </div>
        </header>

        <main className="frames-container">
          <div className="frame-wrapper">
            <div className="frame-header">
              <span>Frame A</span>
              <div className={`sync-indicator ${indicatorA ? 'active' : ''}`}></div>
            </div>
            <iframe ref={frameARef} src="/editor" title="Editor A"></iframe>
          </div>
          
          <div className="frame-wrapper">
            <div className="frame-header">
              <span>Frame B</span>
              <div className={`sync-indicator ${indicatorB ? 'active' : ''}`}></div>
            </div>
            <iframe ref={frameBRef} src="/editor" title="Editor B"></iframe>
          </div>
        </main>

        <aside className="action-log-panel">
          <h2>Action Log (MongoDB)</h2>
          <div className="action-log">
            {logs.map((log, i) => (
              <div key={i} className="log-entry">
                <span className="log-time">[{formatTime(log.timestamp)}]</span>
                <span className="log-source">{log.source}</span> &rarr; 
                <span className="log-type"> {log.type}</span>
                {log.action && <span> (Action: <strong>{log.action}</strong>)</span>}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default Host;
