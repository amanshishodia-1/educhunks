require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const Log = require('./models/Log');

const app = express();
const server = http.createServer(app);
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
const io = new Server(server, {
    cors: {
        origin: [FRONTEND_URL, "http://localhost:5173"], 
        methods: ["GET", "POST"]
    }
});

app.use(cors({
    origin: [FRONTEND_URL, "http://localhost:5173"]
}));
app.use(express.json());

const PORT = process.env.PORT || 5001;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/educhunks';

// Connect to MongoDB
mongoose.connect(MONGODB_URI)
.then(() => console.log('MongoDB connected successfully'))
.catch(err => console.warn('MongoDB connection error (App will still run locally):', err.message));

// WebSocket Integration
io.on('connection', (socket) => {
    // Client sends a sync update
    socket.on('sync_update', (payload) => {
        // Broadcast to all OTHER connected clients
        socket.broadcast.emit('sync_update', payload);
    });

    // Client is typing
    socket.on('typing', (data) => {
        socket.broadcast.emit('typing', data); // data: { source: 'Frame A' }
    });
});

// API Routes
app.get('/api/logs', async (req, res) => {
    try {
        if (mongoose.connection.readyState === 1) {
            const logs = await Log.find().sort({ timestamp: -1 }).limit(50);
            res.json(logs);
        } else {
            res.json([]);
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// We accept batched logs here now to prevent DB spam
app.post('/api/logs', async (req, res) => {
    try {
        let logsToSave = req.body;
        if (!Array.isArray(logsToSave)) {
            logsToSave = [logsToSave];
        }

        const newLogs = logsToSave.map(log => ({
            source: log.source,
            type: log.type,
            action: log.action
        }));
        
        if (mongoose.connection.readyState === 1 && newLogs.length > 0) {
            await Log.insertMany(newLogs);
        }
        res.status(201).json({ success: true, count: newLogs.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

server.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
