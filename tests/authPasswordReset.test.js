const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

const User = require("../src/models/user.model");
const emailService = require("../src/services/email/email.service");
const authService = require("../src/services/auth/auth.service");

const makeQuery = (doc) => ({
  select() {
    return Promise.resolve(doc);
  }
});

test("requestPasswordReset stores a hashed OTP and sends it by email", async () => {
  const originalFindOne = User.findOne;
  const originalSendPasswordResetOtp = emailService.sendPasswordResetOtp;
  const email = "traveler@example.com";
  const user = {
    isActive: true,
    isEmailVerified: true,
    async save() {
      this.saved = true;
    }
  };
  let sent;

  User.findOne = (query) => {
    assert.deepEqual(query, { email });
    return makeQuery(user);
  };
  emailService.sendPasswordResetOtp = async (to, otp, expiresInMinutes) => {
    sent = { to, otp, expiresInMinutes };
  };

  try {
    await authService.requestPasswordReset(email);

    assert.equal(user.saved, true);
    assert.equal(user.passwordResetOtpAttempts, 0);
    assert.ok(user.passwordResetOtpHash);
    assert.ok(user.passwordResetOtpExpiresAt instanceof Date);
    assert.equal(sent.to, email);
    assert.equal(sent.expiresInMinutes, 5);
    assert.match(sent.otp, /^\d{6}$/);
    assert.equal(await bcrypt.compare(sent.otp, user.passwordResetOtpHash), true);
  } finally {
    User.findOne = originalFindOne;
    emailService.sendPasswordResetOtp = originalSendPasswordResetOtp;
  }
});

test("requestPasswordReset is silent for inactive, missing, or unverified users", async () => {
  const originalFindOne = User.findOne;
  const originalSendPasswordResetOtp = emailService.sendPasswordResetOtp;
  let sendCalls = 0;

  emailService.sendPasswordResetOtp = async () => {
    sendCalls += 1;
  };

  try {
    for (const doc of [null, { isActive: false, isEmailVerified: true }, { isActive: true, isEmailVerified: false }]) {
      User.findOne = () => makeQuery(doc);
      await authService.requestPasswordReset("hidden@example.com");
    }

    assert.equal(sendCalls, 0);
  } finally {
    User.findOne = originalFindOne;
    emailService.sendPasswordResetOtp = originalSendPasswordResetOtp;
  }
});

test("resetPassword changes the password and clears reset OTP fields", async () => {
  const originalFindOne = User.findOne;
  const otp = "123456";
  const user = {
    isActive: true,
    isEmailVerified: true,
    passwordHash: await bcrypt.hash("old-password", 4),
    passwordResetOtpHash: await bcrypt.hash(otp, 4),
    passwordResetOtpExpiresAt: new Date(Date.now() + 60_000),
    passwordResetOtpAttempts: 2,
    async save() {
      this.saved = true;
    }
  };

  User.findOne = () => makeQuery(user);

  try {
    await authService.resetPassword({
      email: "traveler@example.com",
      otp,
      newPassword: "new-password"
    });

    assert.equal(user.saved, true);
    assert.equal(await bcrypt.compare("new-password", user.passwordHash), true);
    assert.ok(user.passwordChangedAt instanceof Date);
    assert.equal(user.passwordResetOtpHash, null);
    assert.equal(user.passwordResetOtpExpiresAt, null);
    assert.equal(user.passwordResetOtpAttempts, 0);
  } finally {
    User.findOne = originalFindOne;
  }
});

test("resetPassword increments attempts when OTP is wrong", async () => {
  const originalFindOne = User.findOne;
  const originalUpdateOne = User.updateOne;
  const user = {
    _id: "user-id",
    isActive: true,
    isEmailVerified: true,
    passwordResetOtpHash: await bcrypt.hash("123456", 4),
    passwordResetOtpExpiresAt: new Date(Date.now() + 60_000),
    passwordResetOtpAttempts: 0
  };
  let update;

  User.findOne = () => makeQuery(user);
  User.updateOne = async (query, operation) => {
    update = { query, operation };
  };

  try {
    await assert.rejects(
      authService.resetPassword({
        email: "traveler@example.com",
        otp: "654321",
        newPassword: "new-password"
      }),
      /OTP không đúng/
    );

    assert.deepEqual(update, {
      query: { _id: "user-id" },
      operation: { $inc: { passwordResetOtpAttempts: 1 } }
    });
  } finally {
    User.findOne = originalFindOne;
    User.updateOne = originalUpdateOne;
  }
});
