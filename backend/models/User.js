const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    address: { type: String, required: true },
    
    // Identity Verification
    idImage: { type: String },
    selfieImage: { type: String },
    isVerified: { type: Boolean, default: false },

    // Profile Info
    profileImage: { type: String, default: "" },
    phone: { type: String, default: "" },
    joinDate: { type: Date, default: Date.now },

    // 🏆 GAMIFICATION & REWARDS (New!)
    points: { type: Number, default: 0 },
    badges: [{ type: String }], // e.g. ["Eco Beginner", "First Scan"]
    
    // 📜 SCAN HISTORY (New!)
    scanHistory: [{
        item: String,       // e.g. "Plastic Bottle"
        category: String,   // e.g. "Recyclable"
        image: String,      // Path to image
        date: { type: Date, default: Date.now }
    }],

    // Stats Counters
    stats: {
        recyclable: { type: Number, default: 0 },
        upcyclable: { type: Number, default: 0 },
        compostable: { type: Number, default: 0 },
        surrendered: { type: Number, default: 0 }
    }
});

module.exports = mongoose.model('User', UserSchema);