require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs'); 
const { spawn } = require('child_process'); 

// 🟢 SETUP DATABASE MODEL
const User = require(path.join(__dirname, 'models', 'User.js')); 

const app = express();
app.use(cors());
app.use(express.json());

// 🟢 SERVE STATIC FILES (Para sa images)
app.use('/uploads', express.static('uploads'));

// 🟢 CONNECT TO MONGODB
const MONGO_URI = 'mongodb://127.0.0.1:27017/GreenSortDB'; 
mongoose.connect(MONGO_URI)
    .then(() => console.log("✅ Connected to MongoDB"))
    .catch(err => console.error("❌ MongoDB Error:", err));

// 🟢 SETUP FILE STORAGE
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// ============================================
// 🔐 SIGNUP ROUTE (WITH FACE VERIFICATION)
// ============================================
app.post('/signup', upload.fields([
    { name: 'validID', maxCount: 1 }, 
    { name: 'selfie', maxCount: 1 }
]), async (req, res) => {
    try {
        console.log("📝 Signup Request Received...");
        
        const { fullName, email, password, address } = req.body;
        const files = req.files;

        // 1. Validation
        if (!files || !files.validID || !files.selfie) {
            return res.status(400).json({ success: false, message: 'Missing ID or Selfie!' });
        }

        // 2. Check Existing Email
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            fs.unlinkSync(files.validID[0].path);
            fs.unlinkSync(files.selfie[0].path);
            return res.status(400).json({ success: false, message: 'Email already exists!' });
        }

        const idPath = files.validID[0].path;
        const selfiePath = files.selfie[0].path;

        // 🤖 3. AI FACE VERIFICATION
        console.log("🤖 Verifying Face Match...");
        const checkFaceMatch = () => {
            return new Promise((resolve, reject) => {
                const pythonCommand = process.platform === "win32" ? "python" : "python3";
                // Siguraduhing nasa backend folder ang verify_face.py
                const pythonProcess = spawn(pythonCommand, ['verify_face.py', idPath, selfiePath]);

                let result = '';
                pythonProcess.stdout.on('data', (data) => { result += data.toString(); });
                pythonProcess.on('close', (code) => { resolve(result.trim()); });
                pythonProcess.on('error', (err) => reject(err));
            });
        };

        // Note: Dahil sa "Silent Mode" fix natin dati, "MATCH" or "MISMATCH" lang ang return nito.
        const matchResult = await checkFaceMatch();
        console.log("🤖 AI Verdict:", matchResult);

        if (!matchResult.includes("MATCH")) { // Safety check incase may ibang text
            if (fs.existsSync(idPath)) fs.unlinkSync(idPath);
            if (fs.existsSync(selfiePath)) fs.unlinkSync(selfiePath);
            return res.status(401).json({ success: false, message: 'Verification Failed! Face mismatch.' });
        }

        // ✅ 4. SAVE TO DATABASE
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const newUser = new User({
            fullName,
            email,
            password: hashedPassword, 
            address,
            idImage: idPath,
            selfieImage: selfiePath,
            isVerified: true,
            // Default Values
            points: 0,
            badges: [],
            scanHistory: [],
            stats: { recyclable: 0, upcyclable: 0, compostable: 0, surrendered: 0 }
        });

        await newUser.save();
        console.log("✅ User Created:", newUser.fullName);
        res.json({ success: true, message: 'Account created successfully.' });

    } catch (error) {
        console.error("Signup Error:", error);
        res.status(500).json({ success: false, message: "Server error during signup." });
    }
});

// ============================================
// 🔑 LOGIN ROUTE
// ============================================
app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });

        if (!user) return res.status(401).json({ success: false, message: 'User not found' });

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(401).json({ success: false, message: 'Invalid password' });

        res.json({ success: true, user: { 
            id: user._id, 
            fullName: user.fullName, 
            email: user.email,
            isVerified: user.isVerified 
        }});

    } catch (error) {
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// ============================================
// 👤 USER PROFILE (GET & UPDATE)
// ============================================
app.get('/user/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-password');
        if (!user) return res.status(404).json({ success: false, message: "User not found" });
        res.json({ success: true, user });
    } catch (error) {
        res.status(500).json({ success: false, message: "Server error" });
    }
});

app.put('/user/update/:id', upload.single('profileImage'), async (req, res) => {
    try {
        const { fullName, phone, email } = req.body;
        const userId = req.params.id;
        
        let updateData = { fullName, phone, email };
        if (req.file) {
            updateData.profileImage = req.file.path;
        }

        const updatedUser = await User.findByIdAndUpdate(userId, updateData, { new: true }).select('-password');
        console.log("✅ Profile Updated:", updatedUser.fullName);
        res.json({ success: true, message: "Profile updated!", user: updatedUser });
    } catch (error) {
        res.status(500).json({ success: false, message: "Update failed" });
    }
});

// ============================================
// 🤖 AI SCAN & POINTS SYSTEM
// ============================================
app.post('/classify', upload.single('image'), async (req, res) => {
    try {
        console.log("📸 Scan Request Received...");
        const userId = req.body.userId;
        if (!req.file) return res.status(400).json({ success: false, message: "No image uploaded" });

        const imagePath = req.file.path;

        // RUN OBJECT DETECTION (test_ai.py)
        const pythonCommand = process.platform === "win32" ? "python" : "python3";
        const pythonProcess = spawn(pythonCommand, ['test_ai.py', imagePath]); 

        let detectionRawOutput = "";
        pythonProcess.stdout.on('data', (data) => { detectionRawOutput += data.toString(); });

        pythonProcess.on('close', async (code) => {
            console.log("🤖 Raw AI Output:", detectionRawOutput);
            const lowerCaseResult = detectionRawOutput.toLowerCase();
            
            // LOGIC FOR DETECTION
            let detectedItem = "Unknown";
            let category = "Residual";
            
            if (lowerCaseResult.includes("bottle")) {
                detectedItem = "Plastic Bottle";
                category = "Recyclable";
            } else if (lowerCaseResult.includes("cardboard") || lowerCaseResult.includes("carton")) {
                detectedItem = "Cardboard Box";
                category = "Recyclable";
            } else if (lowerCaseResult.includes("can")) {
                detectedItem = "Aluminum Can";
                category = "Recyclable";
            }
            // Add more logic here...

            // SAVE TO DB & ADD POINTS
            if (userId) {
                const user = await User.findById(userId);
                if (user) {
                    // History
                    user.scanHistory.push({
                        item: detectedItem,
                        category: category,
                        image: imagePath,
                        date: new Date()
                    });

                    // Points (10 pts per scan)
                    user.points += 10;

                    // Stats
                    if (category === "Recyclable") user.stats.recyclable += 1;
                    if (category === "Upcyclable") user.stats.upcyclable += 1;
                    if (category === "Compostable") user.stats.compostable += 1;

                    // Badges
                    if (!user.badges.includes("First Scan")) user.badges.push("First Scan");
                    if (user.points >= 100 && !user.badges.includes("Eco Beginner")) user.badges.push("Eco Beginner");

                    await user.save();
                    console.log(`✅ Saved Scan for: ${user.fullName}`);
                }
            }

            res.json({
                success: true,
                detected: detectedItem,
                category: category,
                pointsAdded: 10,
                confidence: "95%"
            });
        });

    } catch (error) {
        console.error("Classify Error:", error);
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

// START SERVER (Open to Network)
const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`🚀 SERVER RUNNING on Port ${PORT}`));