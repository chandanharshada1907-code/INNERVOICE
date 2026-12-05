const express = require("express");

const allowDevOtpBypass = () =>
    process.env.NODE_ENV === "development" &&
    process.env.ALLOW_DEV_OTP_BYPASS === "true";
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("../db");
const otpService = require("../services/otp-service");

const router = express.Router();
const V = require("../middleware/inputValidation");


// ======================================
// POST /api/auth/register
// Register new user and initiate OTP verification
// Body: { name, email, phone_number, password }
// ======================================


router.post("/register", async (req, res) => {

    const { name, email: rawEmail, phone_number: rawPhone, password } = req.body || {};

    const email = typeof rawEmail === "string"
        ? rawEmail.trim().toLowerCase()
        : "";

    const phone_number = typeof rawPhone === "string"
        ? rawPhone.replace(/\D/g, "") || null
        : null;

    if (!V.text(name,200) ||
        !email || typeof password !== "string") {
        return res.status(400).json({
            success: false,
            message: "Name, email and password are required"
        });
    }

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
            success: false,
            message: "Invalid email format"
        });
    }

    if ([...password].length < 15 || Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least 15 characters and must not exceed 72 UTF-8 bytes."
        });
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) {
        return res.status(503).json({
            success: false,
            message: "Email verification service is unavailable"
        });
    }

    const query = (sql, params) => new Promise((resolve, reject) => {
        db.query(sql, params, (err, result) => {
            if (err) reject(err);
            else resolve(result);
        });
    });

    try {

        const existing = await query(
            "SELECT id FROM users WHERE email = ?",
            [email]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const emailOTP = otpService.generateOTP();
        const emailOTPHash = await otpService.hashOTP(emailOTP);
        const expiry = otpService.calculateOTPExpiry();

        const result = await query(
            "INSERT INTO users (name, email, phone_number, password, email_otp_hash, email_otp_expires_at, email_otp_attempts, email_otp_sent_at, email_verified, phone_verified) VALUES (?, ?, ?, ?, ?, ?, 0, ?, FALSE, FALSE)",
            [
                name.trim(),
                email,
                phone_number,
                passwordHash,
                emailOTPHash,
                expiry,
                new Date()
            ]
        );

        let delivery;

        try {
            delivery = await otpService.sendEmailOTP(email, emailOTP);
        } catch {
            delivery = { success: false };
        }

        return res.status(201).json({
            success: true,
            message: delivery.success
                ? "Registration successful! Please verify your email."
                : "Account created. Please request a new email OTP.",
            user_id: result.insertId,
            email_sent: !!delivery.success,
            sms_sent: false,
            auto_verified: false,
            phone_verification_required: false
        });

    } catch (error) {

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "Email or phone number already registered"
            });
        }

        console.error("Registration error:", error.code);

        return res.status(500).json({
            success: false,
            message: "Registration failed"
        });
    }
});

router.post("/login", async (req, res) => {

    const { email: rawEmail, password } = req.body || {};

    const email = typeof rawEmail === "string"
        ? rawEmail.trim().toLowerCase()
        : "";

    if (!email || typeof password !== "string" || !password) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required"
        });
    }

    if (
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid login credentials"
        });
    }

    try {

        const results = await new Promise((resolve, reject) => {
            db.query(
                "SELECT * FROM users WHERE email = ?",
                [email],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows);
                }
            );
        });

        if (!results || results.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const user = results[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        if (!user.email_verified) {
            return res.status(403).json({
                success: false,
                message: "Please complete email verification.",
                email_verified: false,
                phone_verification_required: false,
                user_id: user.id
            });
        }

        const uid = user.user_id || user.id;

        const token = jwt.sign(
            {
                id: uid,
                user_id: uid,
                name: user.name,
                email: user.email,
                role: user.role || "user"
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.status(200).json({
            success: true,
            message: "Login successful!",
            token: token,
            user: {
                id: uid,
                user_id: uid,
                name: user.name,
                email: user.email,
                streak: user.streak || 0,
                role: user.role || "user"
            }
        });

    } catch (error) {

        console.error("Login operation failed.");

        return res.status(500).json({
            success: false,
            message: "Unable to complete login. Please try again."
        });
    }
});


// ======================================
// POST /api/auth/verify-email-otp
// Verify email OTP
// Body: { user_id, email_otp }
// ======================================

function createSecureOTPHandler(type) {

    if (!["email", "phone"].includes(type)) {
        throw new Error("Invalid OTP handler type");
    }

    return async (req, res) => {

        const body = req.body || {};
        const rawId = body.user_id;
        const otp = body[`${type}_otp`];

        const validId =
            typeof rawId === "number" ||
            (
                typeof rawId === "string" &&
                /^[1-9]\d*$/.test(rawId)
            );

        const userId = Number(rawId);

        if (
            !validId ||
            !Number.isSafeInteger(userId) ||
            userId <= 0 ||
            typeof otp !== "string" ||
            !/^[0-9]{6}$/.test(otp)
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid user ID and six-digit OTP required."
            });
        }

        const query = (sql, params) => new Promise(
            (resolve, reject) => {
                db.query(sql, params, (err, result) => {
                    if (err) reject(err);
                    else resolve(result);
                });
            }
        );

        const verified = `${type}_verified`;
        const hash = `${type}_otp_hash`;
        const expiry = `${type}_otp_expires_at`;
        const attempts = `${type}_otp_attempts`;
        const sentAt = `${type}_otp_sent_at`;

        try {

            const rows = await query(
                `SELECT ${verified}, ${hash}, ${expiry}, ${attempts}
                 FROM users WHERE id = ?`,
                [userId]
            );

            const user = rows[0];

            if (
                !user ||
                user[verified] ||
                !user[hash] ||
                otpService.isOTPExpired(user[expiry])
            ) {
                return res.status(400).json({
                    success: false,
                    message: "OTP unavailable or expired."
                });
            }

            const savedHash = user[hash];

            const reserved = await query(
                `UPDATE users
                 SET ${attempts} = COALESCE(${attempts}, 0) + 1
                 WHERE id = ?
                 AND ${verified} = FALSE
                 AND BINARY ${hash} = BINARY ?
                 AND ${expiry} > ?
                 AND COALESCE(${attempts}, 0) < ?`,
                [
                    userId,
                    savedHash,
                    new Date(),
                    otpService.MAX_OTP_ATTEMPTS
                ]
            );

            if (reserved.affectedRows !== 1) {
                return res.status(429).json({
                    success: false,
                    message: "OTP attempts exhausted or code no longer available."
                });
            }

            const validOTP = await otpService.verifyOTP(
                otp,
                savedHash
            );

            if (!validOTP) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid OTP."
                });
            }

            const updated = await query(
                `UPDATE users
                 SET ${verified} = TRUE,
                     ${hash} = NULL,
                     ${expiry} = NULL,
                     ${attempts} = 0,
                     ${sentAt} = NULL
                 WHERE id = ?
                 AND ${verified} = FALSE
                 AND BINARY ${hash} = BINARY ?
                 AND ${expiry} > ?`,
                [userId, savedHash, new Date()]
            );

            if (updated.affectedRows !== 1) {
                return res.status(400).json({
                    success: false,
                    message: "OTP already used, replaced or expired."
                });
            }

            return res.status(200).json({
                success: true,
                message: type === "email"
                    ? "Email verified successfully!"
                    : "Phone verified successfully!"
            });

        } catch (error) {

            console.error("OTP verification failed.");

            return res.status(500).json({
                success: false,
                message: "Unable to verify OTP. Please retry."
            });
        }
    };
}

router.post(
    "/verify-email-otp",
    createSecureOTPHandler("email")
);


// ======================================
// POST /api/auth/verify-phone-otp
// Verify phone OTP
// Body: { user_id, phone_otp }
// ======================================

router.post(
    "/verify-phone-otp",
    createSecureOTPHandler("phone")
);


// ======================================
// POST /api/auth/resend-otp
// Resend OTP (both email and phone, or specific type)
// Body: { user_id, type: "email" | "phone" | "both" }
// ======================================


router.post("/resend-otp", async (req, res) => {

    const { user_id: rawId, type } = req.body || {};

    const validId =
        typeof rawId === "number" ||
        (
            typeof rawId === "string" &&
            /^[1-9]\d*$/.test(rawId)
        );

    const userId = Number(rawId);

    if (
        !validId ||
        !Number.isSafeInteger(userId) ||
        userId <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid user ID"
        });
    }

    if (type !== undefined && type !== "email") {
        return res.status(400).json({
            success: false,
            message: "Only email verification is currently supported"
        });
    }

    if (!process.env.EMAIL_USER ||
        !process.env.EMAIL_PASSWORD) {

        return res.status(503).json({
            success: false,
            message: "Email service is unavailable"
        });
    }

    const query = (sql, params) =>
        new Promise((resolve, reject) => {

            db.query(sql, params, (err, result) => {
                if (err) reject(err);
                else resolve(result);
            });
        });

    try {

        const users = await query(
            `SELECT email, email_verified,
                    email_otp_sent_at
             FROM users
             WHERE id = ?`,
            [userId]
        );

        if (!users.length || users[0].email_verified) {

            return res.status(400).json({
                success: false,
                message: "No pending email verification"
            });
        }

        if (!otpService.canResendOTP(
            users[0].email_otp_sent_at
        )) {

            return res.status(429).json({
                success: false,
                message: "Please wait before requesting another OTP."
            });
        }

        const otp = otpService.generateOTP();
        const hash = await otpService.hashOTP(otp);
        const expiry = otpService.calculateOTPExpiry();

        const now = new Date();

        const cutoff = new Date(
            now.getTime() -
            otpService.RESEND_COOLDOWN_SECONDS * 1000
        );

        const result = await query(
            `UPDATE users
             SET email_otp_hash = ?,
                 email_otp_expires_at = ?,
                 email_otp_attempts = 0,
                 email_otp_sent_at = ?
             WHERE id = ?
             AND email_verified = FALSE
             AND (
                 email_otp_sent_at IS NULL
                 OR email_otp_sent_at <= ?
             )`,
            [hash, expiry, now, userId, cutoff]
        );

        if (result.affectedRows !== 1) {

            return res.status(429).json({
                success: false,
                message: "Please wait before requesting another OTP."
            });
        }

        const delivery = await otpService.sendEmailOTP(
            users[0].email,
            otp
        );

        return res.status(delivery.success ? 200 : 503).json({
            success: !!delivery.success,
            message: delivery.success
                ? "Email OTP resent successfully!"
                : "Email delivery failed. Please try again later.",
            email_sent: !!delivery.success,
            sms_sent: false
        });

    } catch (error) {

        console.error("OTP resend operation failed.");

        return res.status(500).json({
            success: false,
            message: "Unable to resend email OTP"
        });
    }
});


// ======================================
// PUT /api/auth/streak
// Update the logged-in user's streak
// in MySQL. JWT protected.
// Body: { streak }
// ======================================

const verifyToken = require("../middleware/auth");

router.put("/streak", verifyToken, (req, res) => {

    const userId = req.user.id;
    const { streak } = req.body;

    if (!V.integer(streak,0,100000)) {
        return res.status(400).json({
            success: false,
            message: "streak (number) is required"
        });
    }

    const sql = "UPDATE users SET streak = ? WHERE id = ?";

    db.query(sql, [parseInt(streak, 10), userId], (err, result) => {

        if (err) {
            console.error("Error updating streak:");

            return res.status(500).json({
                success: false,
                message: "Failed to update streak"
            });
        }

        res.status(200).json({
            success: true,
            message: "Streak updated",
            streak:  parseInt(streak, 10)
        });

    });

});


module.exports = router;
