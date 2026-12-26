/**
 * Auth Helper
 * Common auth utilities (sanitization, etc.)
 */

/**
 * Remove sensitive fields from user object
 * @param {object} user user object
 * @returns {object} user without password
 */
const sanitizeUser = (user) => {
  if (!user) return null;

  const plainUser = typeof user.toObject === "function"
    ? user.toObject()
    : { ...user };

  if (plainUser._id) {
    plainUser.id = plainUser._id.toString();
  }

  plainUser.role = plainUser.role || "user";
  plainUser.isActive = plainUser.isActive !== false;

  delete plainUser._id;
  delete plainUser.password;
  delete plainUser.passwordHash;
  delete plainUser.personalCodeHash;
  delete plainUser.personalCodeExpiresAt;
  delete plainUser.passwordChangedAt;
  delete plainUser.emailVerificationOtpHash;
  delete plainUser.emailVerificationOtpExpiresAt;
  delete plainUser.emailVerificationOtpAttempts;
  delete plainUser.passwordResetOtpHash;
  delete plainUser.passwordResetOtpExpiresAt;
  delete plainUser.passwordResetOtpAttempts;
  delete plainUser.__v;

  return plainUser;
};

/**
 * Sanitize array of users
 * @param {array} users array of user objects
 * @returns {array} users without passwords
 */
const sanitizeUsers = (users) => {
  if (!Array.isArray(users)) return [];
  return users.map(sanitizeUser);
};

module.exports = {
  sanitizeUser,
  sanitizeUsers
};
