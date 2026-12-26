const nodemailer = require("nodemailer");

let transporter;

const getTransporter = () => {
  if (transporter) {
    return transporter;
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    throw Object.assign(new Error("SMTP configuration is missing"), { status: 500 });
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS) || 10000,
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS) || 10000,
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS) || 15000,
    auth: {
      user,
      pass
    }
  });

  return transporter;
};

const sendOtpEmail = async ({ to, subject, title, otp, expiresInMinutes }) => {
  await getTransporter().sendMail({
    from: `"Smart Tourism" <${process.env.SMTP_USER}>`,
    to,
    subject,
    text: `${title}: ${otp}. Mã có hiệu lực trong ${expiresInMinutes} phút.`,
    html: `
      <p>${title}</p>
      <h2>${otp}</h2>
      <p>Mã có hiệu lực trong ${expiresInMinutes} phút.</p>
      <p>Nếu bạn không yêu cầu mã này, vui lòng bỏ qua email.</p>
    `
  });
};

const sendEmailVerificationOtp = async (to, otp, expiresInMinutes) => {
  await sendOtpEmail({
    to,
    subject: "Mã xác minh email Smart Tourism",
    title: "Mã OTP xác minh email của bạn là",
    otp,
    expiresInMinutes
  });
};

const sendPasswordResetOtp = async (to, otp, expiresInMinutes) => {
  await sendOtpEmail({
    to,
    subject: "Mã đặt lại mật khẩu Smart Tourism",
    title: "Mã OTP đặt lại mật khẩu của bạn là",
    otp,
    expiresInMinutes
  });
};

module.exports = {
  sendEmailVerificationOtp,
  sendPasswordResetOtp
};
