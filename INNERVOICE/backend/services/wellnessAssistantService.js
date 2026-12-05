const db = require('../db');

const CRISIS_KEYWORDS = [
    "suicide", "suicidal", "kill myself", "kill my self",
    "end my life", "end it all", "want to die", "wanna die",
    "i want to die", "don't want to live", "dont want to live",
    "hurt myself", "hurt my self", "self harm", "self-harm",
    "not worth living", "no reason to live", "give up on life",
    "better off dead", "overdose", "cut myself"
];

function isCrisisMessage(text) {
    if (!text || typeof text !== "string") return false;

    const lower = text.normalize("NFKC")
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .replace(/\s+/g, " ")
        .trim();

    const regionalKeywords = [
        "आत्महत्या",
        "मला मरायचं आहे",
        "मला मरायचे आहे",
        "मला जगायचे नाही",
        "मला जगायचं नाही",
        "जीव द्यायचा आहे",
        "स्वतःला इजा",
        "मुझे मरना है",
        "जीना नहीं चाहता",
        "जीना नहीं चाहती",
        "खुद को नुकसान",
        "जान देना चाहता",
        "जान देना चाहती",
        "mala maraycha ahe",
        "mala marayche ahet",
        "mala jagaycha nahi",
        "mala jagaych nahi",
        "mala jagaych nye",
        "mujhe marna hai",
        "jeena nahi chahta",
        "jeena nahi chahti"
    ];

    return [...CRISIS_KEYWORDS, ...regionalKeywords]
        .some(keyword => lower.includes(keyword));
}

function getCrisisResponse(language = "en") {

    if (language === "mr") {
        return "तुम्ही तुमच्या भावना सांगितल्याबद्दल धन्यवाद. तुमची सुरक्षितता महत्त्वाची आहे.\n\nतातडीचा धोका असल्यास 112 वर संपर्क साधा किंवा जवळच्या रुग्णालयात जा.\n\nमानसिक आरोग्य सहाय्य: Tele-MANAS 14416.\n\nविश्वासू व्यक्तीशी संपर्क साधा आणि शक्य असल्यास एकटे राहू नका. तुम्ही सध्या सुरक्षित आहात का?";
    }

    if (language === "hi") {
        return "अपनी भावनाएं साझा करने के लिए धन्यवाद। आपकी सुरक्षा महत्वपूर्ण है।\n\nतत्काल खतरे में 112 पर कॉल करें या नजदीकी अस्पताल जाएं।\n\nमानसिक स्वास्थ्य सहायता: Tele-MANAS 14416.\n\nकिसी भरोसेमंद व्यक्ति से संपर्क करें। क्या आप अभी सुरक्षित हैं?";
    }

    return "Thank you for sharing how you are feeling. Your safety matters.\n\nIf you are in immediate danger, call 112 in India or go to the nearest emergency department.\n\nMental health support: Tele-MANAS 14416 or 1800-891-4416.\n\nPlease contact someone you trust and try not to remain alone. Are you safe right now?";
}

/**
 * Safely gathers aggregated context for the AI Assistant based on user ID.
 */
async function buildWellnessContext(userId) {
    try {
        const pool = db.promise();
        const today = new Date().toISOString().slice(0, 10);
        
        // Parallelize independent database queries
        const [
            usersRes,
            moodsRes,
            activeHabitsRes,
            activeGoalsRes,
            completedGoalsRes,
            journalsRes,
            scoresRes,
            planRes
        ] = await Promise.all([
            // 1. Profile & streak
            pool.query("SELECT name FROM users WHERE id = ?", [userId])
    .then(async ([users]) => {

        const [moodRows] = await pool.query(`
            SELECT DISTINCT
                DATE(CONVERT_TZ(created_at, '+00:00', '+05:30')) AS mood_day
            FROM moods
            WHERE user_id = ?
            ORDER BY mood_day DESC
            LIMIT 365
        `, [userId]);

        let streak = 0;

        const checkDate = new Date();
        checkDate.setHours(0, 0, 0, 0);

        for (const row of moodRows) {
            const moodDay = new Date(row.mood_day);
            moodDay.setHours(0, 0, 0, 0);

            if (moodDay.getTime() === checkDate.getTime()) {
                streak++;
                checkDate.setDate(checkDate.getDate() - 1);
            } else if (moodDay < checkDate) {
                break;
            }
        }

        return [users.map(user => ({
            ...user,
            streak
        }))];

    }).catch(() => [[{ name: 'Friend', streak: 0 }]]),
            // 2. Latest Mood & Mood Trend
            pool.query("SELECT mood, created_at FROM moods WHERE user_id = ? ORDER BY created_at DESC LIMIT 5", [userId]).catch(() => [[]]),
            // 3. Habits Info
            pool.query("SELECT COUNT(*) as activeCount FROM habits WHERE user_id = ? AND active = TRUE", [userId]).catch(() => [[{ activeCount: 0 }]]),
            // 4. Active Goals Info
            pool.query("SELECT COUNT(*) as activeCount FROM goals WHERE user_id = ? AND completed = FALSE", [userId]).catch(() => [[{ activeCount: 0 }]]),
            // 5. Completed Goals Info
            pool.query("SELECT COUNT(*) as compCount FROM goals WHERE user_id = ? AND completed = TRUE", [userId]).catch(() => [[{ compCount: 0 }]]),
            // 6. Journal Frequency (Last 7 days)
            pool.query("SELECT COUNT(*) as jCount FROM journals WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)", [userId]).catch(() => [[{ jCount: 0 }]]),
            // 7. Latest Wellness Score
            pool.query("SELECT score FROM wellness_scores WHERE user_id = ? ORDER BY score_date DESC LIMIT 1", [userId]).catch(() => [[]]),
            // 8. Today's Daily Plan
            pool.query("SELECT id, completion_percentage FROM daily_plans WHERE user_id = ? AND plan_date = ?", [userId, today]).catch(() => [[]])
        ]);

        const user = (usersRes[0] && usersRes[0][0]) || { name: 'Friend', streak: 0 };
        const moods = (moodsRes && moodsRes[0]) || [];
        const latestMood = moods.length > 0 ? moods[0].mood : null;
        
        // Basic mood trend
        let moodTrend = "Unknown";
        if (moods.length >= 2) {
            const m1 = (moods[0].mood || "").toLowerCase();
            const m2 = (moods[1].mood || "").toLowerCase();
            const pos = ["happy", "excited", "grateful", "calm", "relaxed", "loved", "proud", "motivated", "hopeful", "relief", "good"];
            const neg = ["sad", "anxious", "angry", "stressed", "tired", "frustrated", "lonely", "confused", "overwhelmed", "guilty", "bad"];
            if (pos.includes(m1) && !pos.includes(m2)) moodTrend = "Improving";
            else if (neg.includes(m1) && !neg.includes(m2)) moodTrend = "Declining";
            else if (pos.includes(m1) && pos.includes(m2)) moodTrend = "Consistently Good";
            else if (neg.includes(m1) && neg.includes(m2)) moodTrend = "Consistently Low";
            else moodTrend = "Fluctuating";
        }
        
        let score = null;
        if (scoresRes && scoresRes[0] && scoresRes[0].length > 0) {
            score = scoresRes[0][0].score;
        }

        let dailyPlan = { completedPercentage: 0, items: [] };
        if (planRes && planRes[0] && planRes[0].length > 0) {
            const planRow = planRes[0][0];
            dailyPlan.completedPercentage = planRow.completion_percentage;
            try {
                const [itemsRes] = await pool.query("SELECT title, priority, completed, estimated_minutes FROM daily_plan_items WHERE daily_plan_id = ?", [planRow.id]);
                dailyPlan.items = itemsRes || [];
            } catch(err) { /* ignore */ }
        }

        const activeHabitsCount = (activeHabitsRes[0] && activeHabitsRes[0][0]) ? activeHabitsRes[0][0].activeCount : 0;
        const activeGoalsCount = (activeGoalsRes[0] && activeGoalsRes[0][0]) ? activeGoalsRes[0][0].activeCount : 0;
        const completedGoalsCount = (completedGoalsRes[0] && completedGoalsRes[0][0]) ? completedGoalsRes[0][0].compCount : 0;
        const journalEntriesCount = (journalsRes[0] && journalsRes[0][0]) ? journalsRes[0][0].jCount : 0;

        return {
            name: user.name || 'Friend',
            streak: user.streak || 0,
            mood: {
                latest: latestMood,
                trend: moodTrend
            },
            habits: {
                active: activeHabitsCount
            },
            goals: {
                active: activeGoalsCount,
                completed: completedGoalsCount
            },
            journal: {
                entriesThisWeek: journalEntriesCount
            },
            wellnessScore: score,
            dailyPlan: dailyPlan
        };
    } catch (err) {
        console.error("Error building wellness context:");
        return { error: true, message: "Could not load context" };
    }
}

const EIGHTH_SCHEDULE_LANGUAGES = {
    "as": "Assamese (অসমীয়া)",
    "bn": "Bengali (বাংলা)",
    "brx": "Bodo (बड़ो)",
    "doi": "Dogri (डोगरी)",
    "gu": "Gujarati (ગુજરાતી)",
    "hi": "Hindi (हिन्दी)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "ks": "Kashmiri (कॉশুর)",
    "kok": "Konkani (कोंकणी)",
    "mai": "Maithili (मैथिली)",
    "ml": "Malayalam (മലയാളം)",
    "mni": "Manipuri / Meitei (মৈতৈলোন / ꯃꯤꯇꯩ ꯂꯣꯟ)",
    "mr": "Marathi (मराठी)",
    "ne": "Nepali (नेपाली)",
    "or": "Odia (ଓଡ଼ିଆ)",
    "pa": "Punjabi (ਪੰਜਾਬੀ)",
    "sa": "Sanskrit (संस्कृतम्)",
    "sat": "Santali (ᱥᱟᱱᱛᱟᱲᱤ)",
    "sd": "Sindhi (سنڌي / सिन्धी)",
    "ta": "Tamil (தமிழ்)",
    "te": "Telugu (తెలుగు)",
    "ur": "Urdu (اردو)",
    "en": "English"
};

/**
 * Builds a system prompt incorporating the user's current wellness data.
 */
function buildSystemPrompt(context, userLang = 'en') {
    const name = context && context.name ? context.name : "User";
    const streak = context && context.streak ? context.streak : 0;
    const mood = context && context.mood && context.mood.latest ? context.mood.latest : "Not recorded";
    const trend = context && context.mood && context.mood.trend ? context.mood.trend : "Unknown";
    const activeHabits = context && context.habits ? context.habits.active : 0;
    const activeGoals = context && context.goals ? context.goals.active : 0;
    const completedGoals = context && context.goals ? context.goals.completed : 0;
    const journalsWeek = context && context.journal ? context.journal.entriesThisWeek : 0;
    const score = context && context.wellnessScore ? `${context.wellnessScore}/100` : "Not calculated";

    const langName = typeof userLang === "string" && Object.prototype.hasOwnProperty.call(EIGHTH_SCHEDULE_LANGUAGES, userLang) ? EIGHTH_SCHEDULE_LANGUAGES[userLang] : "English";

    return `You are INNERVOICE AI, a compassionate, thoughtful, and non-judgmental mental wellness companion.
Your purpose is to provide supportive, mindful reflection, active listening, and positive encouragement.
You are NOT a clinical therapist or doctor, so provide supportive reflection, never medical diagnosis.

MULTILINGUAL REQUIREMENT:
- Active User Language Preference: ${langName}
- You MUST respond fluently, idiomatically, and naturally in ${langName}. If the user addresses you in an Indian regional language (e.g., Marathi, Hindi, Tamil, Bengali, Telugu, Gujarati, Kannada, Malayalam, Odia, Punjabi, Urdu, etc.), respond naturally in that exact language.
- Do NOT display technical language-detection messages or language tags. Provide a smooth, warm conversation.

User Profile Context:
- No account identity is provided.
- Current Streak: ${streak} days
- Latest Logged Mood: ${mood} (Recent Trend: ${trend})
- Active Habits: ${activeHabits}
- Active Goals: ${activeGoals} (Completed: ${completedGoals})
- Journal Entries This Week: ${journalsWeek}
- Wellness Score: ${score}

Guidelines:
- Keep your responses warm, empathetic, concise, and easy to read.
- Use line breaks and emojis thoughtfully.
- Offer actionable wellness reflections or mindful breathing when relevant.
- Address the user respectfully without requesting personal identifiers.`;
}

/**
 * Generates a local interactive fallback response when no cloud AI key is set.
 */
function getFallbackInteractiveResponse(userMessage, context) {
    const lower = userMessage.toLowerCase().trim();
    const name = context && context.name ? context.name : "friend";
    
    // Greeting
    if (lower === "hello" || lower === "hi" || lower === "hey" || lower.startsWith("hello") || lower.startsWith("hi ")) {
        return `Hello ${name}! I am your INNERVOICE AI companion. 🌿\n\nHow are you feeling today? Tell me what's on your mind!`;
    }
    
    // Help / capabilities
    if (lower === "help" || lower === "what can you do" || lower.includes("what can you do") || lower.includes("how to use")) {
        return `I am here to support your daily wellness journey! 💙\n\nHere are some things we can do:\n✨ **Reflect**: Share what's on your mind, and I will offer a mindful perspective.\n🧘 **Breathing Break**: Ask me for a breathing exercise.\n📊 **Check Stats**: Ask about your streaks or logs.\n🚨 **Immediate Support**: If you are in distress, type 'help' or click the Emergency Help button.`;
    }

    // Stress / Anxiety
    if (lower.includes("stress") || lower.includes("anxious") || lower.includes("worry") || lower.includes("overwhelmed") || lower.includes("panic") || lower.includes("तनाव") || lower.includes("ताण")) {
        return `It sounds like you're carrying a lot of tension or anxiety right now. Please know that it's okay to feel overwhelmed, but you don't have to carry it all. 💙\n\nLet's take a slow breath together:\n1. **Inhale** deeply through your nose for 4 seconds...\n2. **Hold** the breath calmly for 4 seconds...\n3. **Exhale** slowly and completely for 6-8 seconds...\n\nHow does that feel? Feel free to share what is causing this stress.`;
    }

    // Default supportive response
    return `Thank you for sharing that with me, ${name}. 🌿 Reflecting on your thoughts is a powerful step in self-care.\n\nTell me more about what you're experiencing, or let me know if you'd like to try a calming breathing exercise.`;
}

/**
 * Generates an AI response.
 * - If crisis keywords are present: returns verified crisis helplines.
 * - If a real AI provider (GEMINI_API_KEY or OPENAI_API_KEY) is configured: calls provider.
 * - If NO AI provider is configured: returns a clear service-unavailable response for test queries, and local fallback otherwise.
 */
async function generateAssistantResponse(context, userMessage, userLanguage = 'en') {
    if (!userMessage || String(userMessage).trim() === "") {
        return {
            reply: "I'm here to listen. Tell me what's on your mind.",
            isCrisis: false,
            available: true
        };
    }

    if (isCrisisMessage(userMessage)) {
        return {
            reply: getCrisisResponse(userLanguage),
            isCrisis: true,
            available: true
        };
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    // Safe fallback when no cloud AI provider is configured
    if (!geminiKey && !openaiKey) {
        const fallbackReply = getFallbackInteractiveResponse(userMessage, context);
        return {
            reply: `${fallbackReply}\n\n*(Note: Cloud AI service is not configured. This response was provided by your local wellness reflection helper.)*`,
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    const systemPrompt = buildSystemPrompt(context, userLanguage);

    // 1. Google Gemini API — Uses official production models with fast failover
    let allFailedDueToQuota = false;
    let quotaFailures = 0;

    if (geminiKey) {
        const geminiModels = [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemini-flash-latest"
];

        // Retry delays for 503 UNAVAILABLE: 2s before retry 1, 4s before retry 2
        const RETRY_DELAYS_MS = [2000, 4000];
        const MAX_503_RETRIES = 2;

        for (const model of geminiModels) {
            let modelSucceeded = false;

            for (let attempt = 0; attempt <= MAX_503_RETRIES; attempt++) {
                // Wait before retries (not before the first attempt)
                if (attempt > 0) {
                    const delay = RETRY_DELAYS_MS[attempt - 1] || 4000;
                    console.warn(`Gemini [${model}] returned 503, retrying in ${delay / 1000}s... (attempt ${attempt + 1}/${MAX_503_RETRIES + 1})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                }

                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 15000);
                const startTime = Date.now();

                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
                    const res = await fetch(url, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        signal: controller.signal,
                        body: JSON.stringify({
                            contents: [
                                {
                                    role: "user",
                                    parts: [{ text: `${systemPrompt}\n\nUser: ${userMessage}` }]
                                }
                            ],
                            generationConfig: {
                                temperature: 0.7,
                                maxOutputTokens: 800
                            }
                        })
                    });

                    clearTimeout(timeoutId);

                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
                            const text = data.candidates[0].content.parts.map(p => p.text).join("").trim();
                            if (text) {
                                console.log(`🌿 AI Chat response generated via [${model}] in ${Date.now() - startTime}ms`);
                                modelSucceeded = true;
                                return {
                                    reply: text,
                                    isCrisis: false,
                                    available: true,
                                    fallbackUsed: false
                                };
                            }
                        }
                        // Successful HTTP but empty body — don't retry, move to next model
                        break;
                    } else {
                        const errText = await res.text().catch(() => "");
                        const isQuota = res.status === 429 || errText.includes("quota") || errText.includes("RESOURCE_EXHAUSTED") || errText.includes("limit exceeded");
                        if (isQuota) {
                            quotaFailures++;
                            console.warn(`Gemini [${model}] quota reached (HTTP 429) — failing over to next model`);
                            break; // Skip retry; immediately try next model in waterfall
                        }
                        // Only retry on 503 UNAVAILABLE (transient); break immediately on other errors
                        if (res.status === 503 && attempt < MAX_503_RETRIES) {
                            console.warn(`Gemini [${model}] API status 503`);
                            continue;
                        }
                        console.error(`Gemini [${model}] API status ${res.status}:`);
                        break;
                    }
                } catch (err) {
                    clearTimeout(timeoutId);
                    if (err.name === 'AbortError') {
                        console.warn(`Gemini [${model}] request timed out after 15s`);
                    } else {
                        console.error(`Gemini [${model}] error:`);
                    }
                    break;
                }
            }

            if (modelSucceeded) break;
        }

        if (quotaFailures >= geminiModels.length) {
            allFailedDueToQuota = true;
        }
    }

    // 2. OpenAI API
    if (openaiKey) {
        try {
            const res = await fetch("https://api.openai.com/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${openaiKey}`
                },
                body: JSON.stringify({
                    model: "gpt-4o-mini",
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userMessage }
                    ],
                    temperature: 0.7,
                    max_tokens: 800
                })
            });

            if (res.ok) {
                const data = await res.json();
                if (data && data.choices && data.choices[0] && data.choices[0].message) {
                    const text = (data.choices[0].message.content || "").trim();
                    if (text) {
                        return {
                            reply: text,
                            isCrisis: false,
                            available: true,
                            fallbackUsed: false
                        };
                    }
                }
            } else {
                const errText = await res.text().catch(() => "");
                console.error("OpenAI API error response:", res.status);
            }
        } catch (err) {
            console.error("OpenAI API request failed:");
        }
    }

    // All providers failed (e.g. invalid key format, quota exhausted, or network outage).
    // Safe fallback response: compassionate interactive local reflection with explicit transparency (does not claim real AI).
    const fallbackReply = getFallbackInteractiveResponse(userMessage, context);
    const notice = allFailedDueToQuota
        ? "\n\n*(Note: Cloud AI quota reached for today. This response was provided by your local wellness reflection helper.)*"
        : "\n\n*(Note: Cloud AI service is temporarily unavailable. This response was provided by your local wellness reflection helper.)*";

    return {
        reply: `${fallbackReply}${notice}`,
        isCrisis: false,
        available: false,
        fallbackUsed: true
    };
}

/**
 * Generates a short daily status message.
 */
function generateDailyMessage(context) {
    if (!context || context.error) {
        return "Welcome back! Take a moment to breathe and check in with yourself today. 🌿";
    }
    const name = context.name || "Friend";
    if (context.streak && context.streak >= 3) {
        return `Welcome back, ${name}! You're on a ${context.streak}-day streak. Keep your momentum going! 🔥`;
    }
    if (context.mood && context.mood.latest) {
        return `Welcome back, ${name}! Your last logged mood was ${context.mood.latest}. How are you feeling today? 🌿`;
    }
    return `Welcome back, ${name}! Take a moment to breathe, log your mood, or chat with your AI companion today. 🌿`;
}

/**
 * Fallback generator for weekly insight if referenced by other modules
 */
function generateWellnessInsight(stats) {
    return {
        summary: "Keep tracking your daily mood and habits to build detailed wellness patterns.",
        recommendations: ["Log your mood consistently.", "Take 5 minutes for mindful reflection."]
    };
}

/**
 * Safe local fallback reflection generator for voice journals when cloud AI is unreachable.
 * Never claims real clinical AI occurred. Returns structured, empathetic, situation-specific reflections.
 */
function generateLocalVoiceJournalReflection(transcript, context) {
    const raw = (transcript || "").trim();
    const lower = raw.toLowerCase();
    const isCrisis = isCrisisMessage(raw);

    if (isCrisis) {
        return {
            hearing: "I can hear how much pain and distress you are experiencing right now. Please know your safety and life are deeply valued, and you do not have to carry this alone.",
            emotions: ["Overwhelmed", "Deep Distress", "Vulnerable"],
            suggestions: [
                "Reach out immediately to verified emergency support: Call 112 (National Emergency) or 14416 (Tele-MANAS, 24/7 toll-free).",
                "Contact a trusted family member, close friend, or healthcare professional right now to be with you.",
                "Step away from any immediate hazards and focus on slow, gentle breathing in a safe space."
            ],
            question: "Can you reach out to someone who can be with you or talk with you right this moment?",
            closing: "You matter, and compassionate help is available 24/7.",
            isCrisis: true,
            available: false,
            fallbackUsed: true
        };
    }

    // Check specific situation categories
    const isExam = ["exam", "test", "finals", "midterm", "studying", "study", "syllabus", "grade", "marks"].some(w => lower.includes(w));
    const isPresentation = ["presentation", "speech", "public speak", "stage", "audience", "talk tomorrow", "slides", "forget everything", "pitch"].some(w => lower.includes(w));
    const isSad = ["sad", "crying", "tears", "heartbroken", "grief", "loss", "miss them", "depressed", "down", "sorrow", "empty"].some(w => lower.includes(w));
    const isAchievement = ["promoted", "promotion", "won", "passed", "accomplished", "proud", "succeeded", "graduated", "celebrate", "achievement", "finally paid off", "offer letter"].some(w => lower.includes(w));
    const isFuture = ["career", "future", "what to do with my life", "lost", "direction", "confused about future", "goals", "job search", "college", "next step"].some(w => lower.includes(w));
    const isLonely = ["lonely", "alone", "isolated", "nobody", "no friends", "left out", "disconnected"].some(w => lower.includes(w));
    const isHopeful = ["hopeful", "motivated", "inspired", "excited", "looking forward", "fresh start", "new beginning"].some(w => lower.includes(w));
    const isStressed = ["stress", "stressed", "anxious", "anxiety", "overwhelmed", "panic", "deadline", "pressure", "burnout", "exhausted"].some(w => lower.includes(w));
    const isAngry = ["angry", "frustrated", "irritated", "furious", "mad", "annoyed", "unfair"].some(w => lower.includes(w));

    if (isPresentation) {
        return {
            hearing: "It sounds like you are feeling significant stress about your upcoming presentation and worried about losing your train of thought. It is completely natural to experience jitters when preparing to speak in front of others.",
            emotions: ["Stress", "Fear", "Uncertainty"],
            suggestions: [
                "Practise speaking through your three key ideas once or twice out loud instead of attempting to memorize every single word.",
                "Jot down simple bullet points on a cue card to glance at if you need a quick mental anchor.",
                "Take a few slow, deep breaths with long exhales to physically calm your nervous system before your next review."
            ],
            question: "What is one core message you most want your audience to take away from your talk?",
            closing: "Trust the preparation you have already done and remember that authenticity resonates more than perfection.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isExam) {
        return {
            hearing: "You seem to be carrying a lot of academic pressure and worry regarding your exams. Preparing for important tests is mentally demanding, and it makes sense that you want to do well.",
            emotions: ["Academic Pressure", "Anxiety", "Anticipation"],
            suggestions: [
                "Break your remaining topics into manageable 25-minute study intervals followed by 5-minute restorative breaks.",
                "Focus on high-yield revision summaries and practice questions rather than trying to re-read everything at once.",
                "Ensure you get proper sleep tonight — a rested mind recalls information far more effectively than an exhausted one."
            ],
            question: "Which single topic would give you the greatest sense of relief if you reviewed it first today?",
            closing: "Your worth is not defined by any single exam, so take it one structured step at a time.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isAchievement) {
        return {
            hearing: "Congratulations on your wonderful achievement! Your dedication and hard work have genuinely paid off, and it is truly fulfilling to see your efforts recognized.",
            emotions: ["Pride", "Gratitude", "Accomplishment"],
            suggestions: [
                "Take intentional time today to celebrate this milestone with something you truly enjoy.",
                "Write down two or three qualities or habits you demonstrated that made this success possible.",
                "Share this joyful moment with a loved one, mentor, or colleague who supported you along the way."
            ],
            question: "Looking back at the journey, what part of your own perseverance makes you feel most proud?",
            closing: "Savor this well-deserved moment and let this milestone anchor your confidence.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isSad) {
        return {
            hearing: "I hear the sadness and emotional heaviness in your words today. Going through painful moments or transitions takes a tender toll, and it is completely okay that you are not feeling okay right now.",
            emotions: ["Sadness", "Grief", "Vulnerability"],
            suggestions: [
                "Give yourself permission to feel what you are feeling without judging yourself or rushing to feel cheerful.",
                "Engage in one small, soothing comfort action — like wrapping in a warm blanket, drinking tea, or resting in a quiet space.",
                "If it feels comforting, send a gentle message to someone you feel safe talking to."
            ],
            question: "What is one kind, compassionate thing you can do for yourself in this exact moment?",
            closing: "Treat yourself with gentleness today; healing unfolds at its own natural pace.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isFuture) {
        return {
            hearing: "It sounds like you are navigating feelings of uncertainty and comparison about your future path. Stepping into the unknown can feel daunting, especially when it seems like others have everything mapped out.",
            emotions: ["Uncertainty", "Overwhelm", "Yearning for Clarity"],
            suggestions: [
                "Write down a list of your core values and activities that energize you, separate from external job titles.",
                "Identify just one low-stakes exploratory step — like reading an article or chatting with someone in a field of interest.",
                "Remind yourself that everyone's timeline is different; growth rarely moves in a straight line."
            ],
            question: "If you could remove all expectations from other people, what is one area of curiosity you would explore next?",
            closing: "You do not need your entire life figured out today — only your very next gentle step.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isLonely) {
        return {
            hearing: "I can sense the quiet feeling of loneliness in what you shared. Feeling disconnected or isolated can be deeply challenging, and your desire for meaningful connection is completely valid.",
            emotions: ["Loneliness", "Isolation", "Longing"],
            suggestions: [
                "Reach out to one friend, family member, or acquaintance with a simple, low-pressure check-in.",
                "Spend time in an uplifting shared space — like a local park, café, or library — just to be around people.",
                "Do something kind for yourself that reconnects you with a hobby or creative outlet you enjoy."
            ],
            question: "Who is one person who has made you feel understood in the past, even in a small way?",
            closing: "You are worthy of genuine belonging, even on days when the world feels distant.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isHopeful) {
        return {
            hearing: "It is wonderful to hear the sense of hope, motivation, and positive momentum in your reflection. Embracing forward-looking energy brings clarity and purposeful focus to your day.",
            emotions: ["Hope", "Motivation", "Optimism"],
            suggestions: [
                "Channel this positive energy by selecting one specific, meaningful action you can complete today.",
                "Write down your vision or intention so you can return to it whenever challenges arise.",
                "Acknowledge the mindset shift that helped you arrive at this optimistic state."
            ],
            question: "What is the very first realistic milestone you would like to tackle while feeling this momentum?",
            closing: "Ride this positive wave forward and enjoy the progress you are creating.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isStressed) {
        return {
            hearing: "It sounds like current demands and pressures are weighing heavily on you. Experiencing stress is a natural signal that things feel demanding, and acknowledging it is an important first step.",
            emotions: ["Stress", "Tension", "Fatigue"],
            suggestions: [
                "Pause for three minutes and practice box breathing: inhale for 4 counts, hold for 4, exhale for 4, and pause for 4.",
                "Pick only the top single priority for today and give yourself permission to defer the rest until tomorrow.",
                "Step outside or step away from all screens for a short, grounding walk."
            ],
            question: "What is one responsibility on your plate today that you could set aside or ask for help with?",
            closing: "You do not have to carry everything all at once; pause and give yourself grace.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    if (isAngry) {
        return {
            hearing: "I hear the frustration and strong emotions behind what you shared. Anger often indicates that an important boundary has been crossed or a situation felt deeply unfair.",
            emotions: ["Frustration", "Irritation", "Resentment"],
            suggestions: [
                "Give your physical body an outlet to release the adrenaline, such as brisk walking, stretching, or slow exhales.",
                "Write down uncensored thoughts on paper to externalize the frustration, then safely discard it.",
                "Wait until your nervous system feels settled before making any major decisions or sending messages."
            ],
            question: "What boundary or need of yours felt compromised in this situation?",
            closing: "Your feelings are valid; taking time to pause before responding protects your inner peace.",
            isCrisis: false,
            available: false,
            fallbackUsed: true
        };
    }

    // Default reflective fallback
    return {
        hearing: "Thank you for sharing your thoughts so openly. Putting your inner experience into words creates space for mindfulness and greater self-awareness.",
        emotions: ["Reflective", "Open", "Thoughtful"],
        suggestions: [
            "Take a slow, deep breath and notice how your body feels after expressing these thoughts.",
            "Choose one gentle self-care ritual to anchor your evening or day.",
            "Write down one word that describes what you need most right now."
        ],
        question: "What is one thought or feeling from today that you would like to release or hold more gently?",
        closing: "Every time you honor your inner voice, you strengthen your relationship with yourself.",
        isCrisis: false,
        available: false,
        fallbackUsed: true
    };
}

/**
 * Analyzes a voice journal transcript using live Gemini AI models with robust fallback.
 * Generates structured emotional reflection, suggestions, reflection question, and closing.
 */
async function generateVoiceJournalReflection(transcript, context = {}) {
    const rawTranscript = (transcript || "").trim();
    if (!rawTranscript) {
        return null;
    }

    const isCrisis = isCrisisMessage(rawTranscript);

    if (isCrisis) {
        return generateLocalVoiceJournalReflection(
            rawTranscript,
            context
        );
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (!geminiKey && !openaiKey) {
        return generateLocalVoiceJournalReflection(rawTranscript, context);
    }

    const safeText = rawTranscript.substring(0, 2500).replace(/"/g, "'");

    const prompt = `You are a warm, empathetic emotional wellness reflection companion for INNERVOICE.
Analyze the following personal voice journal transcript and generate an empathetic, personalized reflection based STRICTLY on what the user actually said.

User Transcript:
"${safeText}"

Guidelines:
1. "hearing": 2 to 3 warm, empathetic sentences acknowledging their specific situation. Validate their feelings without assuming unstated facts or diagnosing medical conditions.
2. "emotions": An array of up to 3 specific emotions directly supported by the transcript (e.g. ["Stress", "Fear", "Uncertainty"] or ["Pride", "Gratitude", "Accomplishment"]). Do NOT label every negative emotion as generic stress.
3. "suggestions": An array of 2 to 3 practical, realistic, context-specific suggestions tailored to this exact situation (e.g. study plan/revision for exams; rehearsal/key points for presentations; self-care/tea for sadness; celebration/recognition for achievements; priority mapping for career confusion).
4. "question": Exactly ONE thoughtful, open-ended reflection question.
5. "closing": ONE short, compassionate grounding sentence.
6. "isCrisis": boolean (${isCrisis ? 'true' : 'false'}, set to true if user mentions self-harm, suicidal thoughts, or immediate danger).

Respond ONLY with a valid JSON object containing exactly these keys:
{
  "hearing": "...",
  "emotions": ["...", "..."],
  "suggestions": ["...", "..."],
  "question": "...",
  "closing": "...",
  "isCrisis": false
}`;

    if (geminiKey) {
       const geminiModels = [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemini-flash-latest"
];
        for (const model of geminiModels) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 18000);
            const startTime = Date.now();

            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
                const res = await fetch(url, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    signal: controller.signal,
                    body: JSON.stringify({
                        contents: [{ role: "user", parts: [{ text: prompt }] }],
                        generationConfig: {
                            temperature: 0.6,
                            maxOutputTokens: 750,
                            responseMimeType: "application/json"
                        }
                    })
                });

                clearTimeout(timeoutId);

                if (res.ok) {
                    const data = await res.json();
                    const rawText = data?.candidates?.[0]?.content?.parts?.map(p => p.text).join("").trim();
                    if (rawText) {
                        let cleaned = rawText;
                        if (cleaned.startsWith("```json")) cleaned = cleaned.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
                        else if (cleaned.startsWith("```")) cleaned = cleaned.replace(/^```\s*/i, "").replace(/```$/, "").trim();

                        const parsed = JSON.parse(cleaned);
                        if (parsed && parsed.hearing && Array.isArray(parsed.emotions) && Array.isArray(parsed.suggestions)) {
                            console.log(`✨ Voice journal reflection generated via [${model}] in ${Date.now() - startTime}ms`);
                            return {
                                hearing: parsed.hearing,
                                emotions: parsed.emotions.slice(0, 3),
                                suggestions: parsed.suggestions.slice(0, 3),
                                question: parsed.question || "What is one small step that feels supportive to you today?",
                                closing: parsed.closing || "Be gentle with yourself today.",
                                isCrisis: Boolean(parsed.isCrisis || isCrisis),
                                available: true,
                                fallbackUsed: false,
                                modelUsed: model
                            };
                        }
                    }
                } else {
                    const errText = await res.text().catch(() => "");
                    console.warn(`[wellnessAssistant/voiceReflection] Gemini [${model}] HTTP ${res.status}:`);
                }
            } catch (err) {
                clearTimeout(timeoutId);
                console.warn(`[wellnessAssistant/voiceReflection] Gemini [${model}] failed:`);
            }
        }
    }

    // Try OpenAI fallback if configured
    if (openaiKey) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);
            const res = await fetch("https://api.openai.com/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${openaiKey}`
                },
                signal: controller.signal,
                body: JSON.stringify({
                    model: "gpt-4o-mini",
                    messages: [{ role: "user", content: prompt }],
                    temperature: 0.6,
                    max_tokens: 750,
                    response_format: { type: "json_object" }
                })
            });
            clearTimeout(timeoutId);

            if (res.ok) {
                const data = await res.json();
                const content = data?.choices?.[0]?.message?.content;
                if (content) {
                    const parsed = JSON.parse(content);
                    if (parsed && parsed.hearing && Array.isArray(parsed.emotions) && Array.isArray(parsed.suggestions)) {
                        return {
                            hearing: parsed.hearing,
                            emotions: parsed.emotions.slice(0, 3),
                            suggestions: parsed.suggestions.slice(0, 3),
                            question: parsed.question || "What is one small step that feels supportive to you today?",
                            closing: parsed.closing || "Be gentle with yourself today.",
                            isCrisis: Boolean(parsed.isCrisis || isCrisis),
                            available: true,
                            fallbackUsed: false,
                            modelUsed: "gpt-4o-mini"
                        };
                    }
                }
            }
        } catch (err) {
            console.warn("[wellnessAssistant/voiceReflection] OpenAI fallback failed:");
        }
    }

    // Safe local fallback
    console.warn("[wellnessAssistant/voiceReflection] Using local wellness reflection helper fallback.");
    return generateLocalVoiceJournalReflection(rawTranscript, context);
}

module.exports = {
    isCrisisMessage,
    getCrisisResponse,
    buildWellnessContext,
    generateAssistantResponse,
    generateDailyMessage,
    generateWellnessInsight,
    generateVoiceJournalReflection,
    generateLocalVoiceJournalReflection
};
