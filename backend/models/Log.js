const mongoose = require('mongoose');

const LogSchema = new mongoose.Schema({
    source: { type: String, required: true },
    type: { type: String, required: true },
    action: { type: String },
    timestamp: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Log', LogSchema);
