const responseHelper = require("../helpers/response.helper");

const authorizeRoles = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json(responseHelper.error("Authentication required"));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json(responseHelper.error("Bạn không có quyền truy cập tài nguyên này"));
  }

  next();
};

module.exports = {
  authorizeRoles
};
