const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_for_auth_email_verification";

const User = require("../src/models/user.model");
const emailService = require("../src/services/email/email.service");
const authService = require("../src/services/auth/auth.service");

const makeQuery = (doc) => ({
  lean() {
    return Promise.resolve(doc);
  },
  select() {
    return Promise.resolve(doc);
  }
});

test("registerUser stores a hashed verification OTP and sends it by email", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const originalSendEmailVerificationOtp = emailService.sendEmailVerificationOtp;
  const email = "new.traveler@example.com";
  let createdPayload;
  let sent;

  User.findOne = (query) => {
    assert.deepEqual(query, { email });
    return makeQuery(null);
  };
  User.create = async (payload) => {
    createdPayload = payload;
    return {
      _id: { toString: () => "507f1f77bcf86cd799439011" },
      ...payload,
      toObject() {
        return {
          _id: this._id,
          ...payload
        };
      }
    };
  };
  emailService.sendEmailVerificationOtp = async (to, otp, expiresInMinutes) => {
    sent = { to, otp, expiresInMinutes };
  };

  try {
    const result = await authService.registerUser({
      name: "New Traveler",
      email,
      password: "secure-password"
    });

    assert.equal(result.emailSent, true);
    assert.equal(result.user.email, email);
    assert.equal(result.user.isEmailVerified, false);
    assert.equal(createdPayload.isEmailVerified, false);
    assert.equal(createdPayload.emailVerificationOtpAttempts, 0);
    assert.ok(createdPayload.emailVerificationOtpHash);
    assert.ok(createdPayload.emailVerificationOtpExpiresAt instanceof Date);
    assert.equal(sent.to, email);
    assert.equal(sent.expiresInMinutes, 5);
    assert.match(sent.otp, /^\d{6}$/);
    assert.equal(await bcrypt.compare(sent.otp, createdPayload.emailVerificationOtpHash), true);
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    emailService.sendEmailVerificationOtp = originalSendEmailVerificationOtp;
  }
});

test("verifyEmail marks the user verified, clears OTP fields, and returns a token", async () => {
  const originalFindOne = User.findOne;
  const otp = "123456";
  const user = {
    _id: { toString: () => "507f1f77bcf86cd799439011" },
    email: "new.traveler@example.com",
    name: "New Traveler",
    isActive: true,
    isEmailVerified: false,
    emailVerificationOtpHash: await bcrypt.hash(otp, 4),
    emailVerificationOtpExpiresAt: new Date(Date.now() + 60_000),
    emailVerificationOtpAttempts: 1,
    async save() {
      this.saved = true;
    },
    toObject() {
      return { ...this };
    }
  };

  User.findOne = () => makeQuery(user);

  try {
    const result = await authService.verifyEmail({
      email: user.email,
      otp
    });

    assert.equal(user.saved, true);
    assert.equal(user.isEmailVerified, true);
    assert.equal(user.emailVerificationOtpHash, null);
    assert.equal(user.emailVerificationOtpExpiresAt, null);
    assert.equal(user.emailVerificationOtpAttempts, 0);
    assert.equal(typeof result.token, "string");
    assert.equal(result.user.email, user.email);
  } finally {
    User.findOne = originalFindOne;
  }
});

test("verifyEmail increments attempts when OTP is wrong", async () => {
  const originalFindOne = User.findOne;
  const originalUpdateOne = User.updateOne;
  const user = {
    _id: "user-id",
    isActive: true,
    isEmailVerified: false,
    emailVerificationOtpHash: await bcrypt.hash("123456", 4),
    emailVerificationOtpExpiresAt: new Date(Date.now() + 60_000),
    emailVerificationOtpAttempts: 0
  };
  let update;

  User.findOne = () => makeQuery(user);
  User.updateOne = async (query, operation) => {
    update = { query, operation };
  };

  try {
    await assert.rejects(
      authService.verifyEmail({
        email: "new.traveler@example.com",
        otp: "654321"
      }),
      /OTP không đúng/
    );

    assert.deepEqual(update, {
      query: { _id: "user-id" },
      operation: { $inc: { emailVerificationOtpAttempts: 1 } }
    });
  } finally {
    User.findOne = originalFindOne;
    User.updateOne = originalUpdateOne;
  }
});

test("resendEmailVerificationOtp refreshes the OTP for unverified users", async () => {
  const originalFindOne = User.findOne;
  const originalSendEmailVerificationOtp = emailService.sendEmailVerificationOtp;
  const email = "new.traveler@example.com";
  const user = {
    isActive: true,
    isEmailVerified: false,
    async save() {
      this.saved = true;
    }
  };
  let sent;

  User.findOne = () => makeQuery(user);
  emailService.sendEmailVerificationOtp = async (to, otp, expiresInMinutes) => {
    sent = { to, otp, expiresInMinutes };
  };

  try {
    const emailSent = await authService.resendEmailVerificationOtp(email);

    assert.equal(emailSent, true);
    assert.equal(user.saved, true);
    assert.equal(user.emailVerificationOtpAttempts, 0);
    assert.ok(user.emailVerificationOtpHash);
    assert.ok(user.emailVerificationOtpExpiresAt instanceof Date);
    assert.equal(sent.to, email);
    assert.match(sent.otp, /^\d{6}$/);
    assert.equal(await bcrypt.compare(sent.otp, user.emailVerificationOtpHash), true);
  } finally {
    User.findOne = originalFindOne;
    emailService.sendEmailVerificationOtp = originalSendEmailVerificationOtp;
  }
});
