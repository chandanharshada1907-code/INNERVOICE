// =====================================================
// INNERVOICE — Admin Authorization Middleware
// Applied AFTER verifyToken on all /api/admin/* routes.
//
// Chain: verifyToken → requireAdmin → handler
//
// Returns:
//   403  if authenticated user does not have role 'admin'
// =====================================================

function requireAdmin(req, res, next) {
    // req.user is already set by verifyToken
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Admin privileges required.'
        });
    }
    const db = require("../db");
    db.query("SELECT role FROM users WHERE id = ?", [req.user.id], (err, rows) => {
        if (err) return res.status(503).json({success:false,message:"Authorization service unavailable."});
        if (!rows || rows.length !== 1 || rows[0].role !== "admin") return res.status(403).json({success:false,message:"Access denied. Admin privileges required."});
        next();
    });
}

module.exports = requireAdmin;
