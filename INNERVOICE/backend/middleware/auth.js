const jwt = require("jsonwebtoken");

function normalizeUserId(value) {

    if (
        typeof value !== "number" &&
        typeof value !== "string"
    ) {
        return null;
    }

    if (
        typeof value === "string" &&
        !/^[1-9]\d*$/.test(value)
    ) {
        return null;
    }

    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;
}

function verifyToken(req, res, next) {

    const authHeader = req.headers["authorization"];

    const match = typeof authHeader === "string"
        ? /^Bearer ([^\s]+)$/i.exec(authHeader)
        : null;

    if (!match) {
        return res.status(401).json({
            success: false,
            message: "Access denied. Valid token required."
        });
    }

    if (!process.env.JWT_SECRET) {
        return res.status(503).json({
            success: false,
            message: "Authentication service unavailable."
        });
    }

    try {

        const decoded = jwt.verify(
            match[1],
            process.env.JWT_SECRET,
            {
                algorithms: ["HS256"]
            }
        );

        if (
            !decoded ||
            typeof decoded !== "object" ||
            !Number.isFinite(decoded.exp)
        ) {
            throw new Error("Invalid token payload");
        }

        const uid = normalizeUserId(
            decoded.id ?? decoded.user_id
        );

        if (uid === null) {
            throw new Error("Invalid user ID");
        }

        if (
            decoded.id !== undefined &&
            normalizeUserId(decoded.id) !== uid
        ) {
            throw new Error("Invalid ID claim");
        }

        if (
            decoded.user_id !== undefined &&
            normalizeUserId(decoded.user_id) !== uid
        ) {
            throw new Error("Conflicting user ID");
        }

        req.user = {
            ...decoded,
            id: uid,
            user_id: uid
        };

    } catch (err) {

        return res.status(403).json({
            success: false,
            message: "Invalid or expired token. Please login again."
        });
    }

    return next();
}

module.exports = verifyToken;