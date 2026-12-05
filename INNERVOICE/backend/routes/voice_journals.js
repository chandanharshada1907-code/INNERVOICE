const express = require("express");
const db = require("../db");
const verifyToken = require("../middleware/auth");
const { generateVoiceJournalReflection } = require("../services/wellnessAssistantService");

const router = express.Router();
const V = require("../middleware/inputValidation");
router.param("id", V.param);

// ======================================
// POST /api/voice-journals
// Save a voice journal entry
// ======================================
router.post("/", verifyToken, (req, res) => {
    const userId = req.user.user_id || req.user.id;
    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { transcript, duration } = req.body;
    if (!V.text(transcript, 15000) || !V.optionalDisplay(duration, 32)) {
        return res.status(400).json({ success: false, message: "Invalid transcript or duration." });
    }
    if (!transcript) {
        return res.status(400).json({ success: false, message: "Transcript is required" });
    }

    const sql = `
        INSERT INTO voice_journals (user_id, transcript, duration)
        VALUES (?, ?, ?)
    `;

    db.query(sql, [userId, transcript, duration || '00:00'], (err, result) => {
        if (err) {
            console.error("Error saving voice journal:");
            return res.status(500).json({ success: false, message: "Failed to save voice journal" });
        }
        res.status(201).json({
            success: true,
            message: "Voice journal saved!",
            id: result.insertId
        });
    });
});

// ======================================
// GET /api/voice-journals
// Get all voice journals for user (including AI insight)
// ======================================
router.get("/", verifyToken, (req, res) => {
    const userId = req.user.user_id || req.user.id;
    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const sql = `
        SELECT id, transcript, duration, ai_insight, created_at
        FROM voice_journals
        WHERE user_id = ?
        ORDER BY created_at DESC
    `;

    db.query(sql, [userId], (err, results) => {
        if (err) {
            console.error("Error fetching voice journals:");
            return res.status(500).json({ success: false, message: "Failed to fetch voice journals" });
        }

        const parsedJournals = (results || []).map(row => {
            let parsedInsight = null;
            if (row.ai_insight) {
                try {
                    parsedInsight = typeof row.ai_insight === 'string' ? JSON.parse(row.ai_insight) : row.ai_insight;
                } catch (e) {
                    parsedInsight = null;
                }
            }
            return {
                id: row.id,
                transcript: row.transcript,
                duration: row.duration,
                ai_insight: parsedInsight,
                created_at: row.created_at
            };
        });

        res.status(200).json({ success: true, journals: parsedJournals });
    });
});

// ======================================
// POST /api/voice-journals/:id/reflect
// Generate and associate AI Reflection Insight with a voice journal
// ======================================
router.post("/:id/reflect", verifyToken, async (req, res) => {

    if (req.body?.ai_consent !== true) {
        return res.status(403).json({
            success: false,
            available: false,
            message: "User consent is required for voice journal AI reflection."
        });
    }
    const userId = req.user.user_id || req.user.id;
    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const entryId = parseInt(req.params.id, 10);
    if (isNaN(entryId)) {
        return res.status(400).json({ success: false, message: "Invalid ID" });
    }

    const sqlSelect = `
        SELECT id, user_id, transcript, duration, ai_insight
        FROM voice_journals
        WHERE id = ? AND user_id = ?
    `;

    db.query(sqlSelect, [entryId, userId], async (err, rows) => {
        if (err) {
            console.error("Error fetching voice journal for reflection:");
            return res.status(500).json({ success: false, message: "Database error fetching entry" });
        }

        if (!rows || rows.length === 0) {
            return res.status(404).json({ success: false, message: "Voice journal not found or unauthorized" });
        }

        const entry = rows[0];
        const transcript = (entry.transcript || "").trim();

        if (!transcript) {
            return res.status(400).json({ success: false, message: "Cannot reflect on an empty transcript" });
        }

        try {
            const insight = await generateVoiceJournalReflection(transcript, { userId });
            if (!insight) {
                return res.status(500).json({ success: false, message: "Unable to generate reflection at this time" });
            }

            const insightJson = JSON.stringify(insight);
            const sqlUpdate = `
                UPDATE voice_journals
                SET ai_insight = ?
                WHERE id = ? AND user_id = ?
            `;

            db.query(sqlUpdate, [insightJson, entryId, userId], (updErr, result) => {
                if (updErr) {
                    console.error("Error persisting ai_insight to voice_journals:");
                    return res.status(500).json({success:false,message:"Could not save reflection."});
                }

                if (!result || result.affectedRows === 0) return res.status(404).json({success:false,message:"Voice journal not found or unchanged."});
                return res.status(200).json({
                    success: true,
                    id: entryId,
                    insight: insight,
                    available: insight.available,
                    fallbackUsed: insight.fallbackUsed,
                    modelUsed: insight.modelUsed || null
                });
            });

        } catch (genErr) {
            console.error("Error generating voice journal reflection:");
            return res.status(500).json({
                success: false,
                message: "Failed to generate AI reflection insight. Please retry.",
            });
        }
    });
});

// ======================================
// DELETE /api/voice-journals/:id
// Delete a voice journal entry
// ======================================
router.delete("/:id", verifyToken, (req, res) => {
    const userId = req.user.user_id || req.user.id;
    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const entryId = parseInt(req.params.id, 10);
    if (isNaN(entryId)) {
        return res.status(400).json({ success: false, message: "Invalid ID" });
    }

    const sql = `
        DELETE FROM voice_journals
        WHERE id = ? AND user_id = ?
    `;

    db.query(sql, [entryId, userId], (err, result) => {
        if (err) {
            console.error("Error deleting voice journal:");
            return res.status(500).json({ success: false, message: "Failed to delete voice journal" });
        }
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Voice journal not found or unauthorized" });
        }
        res.status(200).json({ success: true, message: "Voice journal deleted" });
    });
});

module.exports = router;
