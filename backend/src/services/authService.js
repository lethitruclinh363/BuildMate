const crypto = require('crypto');
const { ROLES, USER_STATUS } = require('../models/user.model');
const { NOTIFICATION_TYPE } = require('../models/Notification');
const { userRepository } = require('../repositories/userRepository');
const emailProvider = require('../providers/emailProvider');
const notificationService = require('./notificationService');
const { acceptanceForLanguage } = require('./policy.service');
const { syncUserProfileStatus } = require('./profileStatusService');
const { ApiError } = require('../utils/ApiError');
const { signToken } = require('../utils/jwt');
const { env } = require('../config/env');
const { assertAccountIdentityAvailable, throwIfIdentityUniqueConflict } = require('./accountIdentity');
const { normalizeEmail, normalizeVnMobile } = require('../utils/identity');

const PUBLIC_ROLES = [
  ROLES.CUSTOMER,
  ROLES.CONTRACTOR,
  ROLES.MATERIAL_STORE_OWNER,
];

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function generateOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

function hashOtp(purpose, code) {
  return crypto.createHmac('sha256', env.jwtSecret).update(`${purpose}:${String(code || '').trim()}`).digest('hex');
}

function codesMatch(input, stored, purpose) {
  const code = String(input || '').trim();
  const saved = String(stored || '').trim();
  if (!code || !saved) return false;

  const savedHash = /^[a-f\d]{64}$/i.test(saved) ? saved.toLowerCase() : hashOtp(purpose, saved);
  const inputHash = hashOtp(purpose, code);
  return crypto.timingSafeEqual(Buffer.from(inputHash, 'hex'), Buffer.from(savedHash, 'hex'));
}

async function dispatchWelcomeNotification(user, language = 'vi') {
  const isEn = language === 'en';
  const dedupeKey = `welcome_${user._id}`;

  let title = '';
  let message = '';
  let link = '';

  if (user.role === ROLES.CONTRACTOR) {
    title = isEn ? 'Email Verified Successfully' : 'Xác thực email thành công';
    message = isEn
      ? 'Your contractor profile is currently Incomplete. Please complete your profile details and wait for Admin review.'
      : 'Hồ sơ thợ thi công của bạn hiện ở trạng thái Chưa hoàn tất. Vui lòng hoàn tất thông tin hồ sơ và chờ quản trị viên xét duyệt.';
    link = '/contractor/profile';
  } else if (user.role === ROLES.MATERIAL_STORE_OWNER) {
    title = isEn ? 'Email Verified Successfully' : 'Xác thực email thành công';
    message = isEn
      ? 'Your store profile is currently Incomplete. Please update your store details and wait for Admin review.'
      : 'Hồ sơ cửa hàng của bạn hiện ở trạng thái Chưa hoàn tất. Vui lòng cập nhật thông tin cửa hàng và chờ quản trị viên xét duyệt.';
    link = '/store/settings';
  } else {
    title = isEn ? 'Welcome to BuildMate!' : 'Chào mừng bạn đến với BuildMate!';
    message = isEn
      ? 'Your account has been successfully verified. You can now create repair requests and connect with trusted contractors.'
      : 'Tài khoản của bạn đã được xác thực thành công. Bạn đã có thể tạo yêu cầu sửa chữa và kết nối với các đội thợ uy tín.';
    link = '/customer/repair-requests';
  }

  return notificationService.notify({
    userId: user._id,
    title,
    message,
    type: NOTIFICATION_TYPE.WELCOME,
    link,
    meta: { dedupeKey, role: user.role, language },
  });
}

async function issueAndSendOtp(user, preferredLanguage) {
  const otp = generateOtp();
  const sentAt = new Date();
  const issued = await userRepository.issueVerificationOtp({
    userId: user._id,
    codeHash: hashOtp('verify', otp),
    expiresAt: new Date(sentAt.getTime() + OTP_TTL_MS),
    sentAt,
    cooldownBefore: new Date(sentAt.getTime() - OTP_RESEND_COOLDOWN_MS),
  });
  if (!issued) {
    throw new ApiError(429, 'Please wait before requesting another verification code');
  }

  const language = preferredLanguage || user.preferredLanguage || 'vi';

  try {
    const result = await emailProvider.sendVerificationEmail({
      to: user.email,
      name: user.fullName || user.name,
      otp,
      language,
    });
    return { emailSent: Boolean(result.sent) };
  } catch (err) {
    console.error('[email] verification send failed:', err.message);
    if (emailProvider.isSmtpConfigured()) {
      throw new ApiError(503, 'Could not send verification email. Please check email configuration or try resend-code.');
    }
    return { emailSent: false };
  }
}

async function register({ name, fullName, email, password, phoneNumber, role, acceptedPolicy, policyLanguage }) {
  const displayName = fullName || name;

  if (!PUBLIC_ROLES.includes(role)) {
    throw new ApiError(400, 'Invalid role for self-registration');
  }

  if (acceptedPolicy !== true) {
    throw new ApiError(400, 'You must accept the terms and privacy policy');
  }

  const identity = await assertAccountIdentityAvailable({
    email: normalizeEmail(email),
    phone: normalizeVnMobile(phoneNumber),
  });

  const preferredLanguage = (policyLanguage || 'vi').toLowerCase().startsWith('en') ? 'en' : 'vi';
  const { acceptanceVersion } = await acceptanceForLanguage(preferredLanguage);

  let user;
  try {
    user = await userRepository.create({
      name: displayName,
      fullName: displayName,
      email: identity.email,
      password,
      phone: identity.phone,
      phoneNumber: identity.phone,
      acceptedPolicy: true,
      acceptedPolicyVersion: acceptanceVersion,
      acceptedPolicyAt: new Date(),
      preferredLanguage,
      profileStatus: role === ROLES.CUSTOMER ? 'APPROVED' : 'INCOMPLETE',
      role,
      status: USER_STATUS.PENDING_EMAIL,
      emailVerified: false,
    });
  } catch (err) {
    throwIfIdentityUniqueConflict(err);
  }

  const { emailSent } = await issueAndSendOtp(user, preferredLanguage);

  return {
    message: emailSent
      ? 'Please verify your email'
      : 'Please verify your email. SMTP is not configured — check the backend console for the OTP.',
    emailSent,
  };
}

async function verifyEmail({ email, code, language }) {
  const user = await userRepository.findByEmailForVerify(email);
  if (!user) {
    throw new ApiError(404, 'Account not found');
  }

  if (user.emailVerified && user.status === USER_STATUS.ACTIVE) {
    throw new ApiError(400, 'Email is already verified');
  }

  if (!user.verificationCode) {
    throw new ApiError(400, 'No verification code. Please request a new one');
  }

  if (!user.verificationExpire || user.verificationExpire.getTime() < Date.now()) {
    throw new ApiError(400, 'Verification code has expired');
  }

  if ((user.verificationAttempts || 0) >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, 'Too many incorrect verification codes. Request a new code later');
  }

  if (!codesMatch(code, user.verificationCode, 'verify')) {
    const attempt = await userRepository.incrementOtpAttempts({
      userId: user._id,
      kind: 'verification',
      codeHash: user.verificationCode,
      now: new Date(),
      maxAttempts: OTP_MAX_ATTEMPTS,
    });
    if (!attempt || attempt.verificationAttempts >= OTP_MAX_ATTEMPTS) {
      throw new ApiError(429, 'Too many incorrect verification codes. Request a new code later');
    }
    throw new ApiError(400, 'Invalid verification code');
  }

  const verified = await userRepository.consumeVerificationOtp({
    userId: user._id,
    codeHash: user.verificationCode,
    now: new Date(),
    maxAttempts: OTP_MAX_ATTEMPTS,
    activeStatus: USER_STATUS.ACTIVE,
  });
  if (!verified) {
    throw new ApiError(409, 'Verification code expired or was already used');
  }

  const userLang = language || user.preferredLanguage || 'vi';

  // Dispatch Welcome Email (sent exactly once upon activation; non-blocking)
  try {
    await emailProvider.sendWelcomeEmail({
      to: user.email,
      name: user.fullName || user.name,
      role: user.role,
      language: userLang,
    });
  } catch (emailErr) {
    console.error('[email] welcome email dispatch failed:', emailErr.message);
  }

  // Dispatch In-App Notification (deduplicated)
  try {
    await dispatchWelcomeNotification(user, userLang);
  } catch (notifErr) {
    console.error('[notification] welcome notification dispatch failed:', notifErr.message);
  }

  return { message: 'Email verified successfully' };
}

async function resendCode({ email, language }) {
  const user = await userRepository.findByEmailForVerify(email);
  if (!user) {
    throw new ApiError(404, 'Account not found');
  }

  if (user.emailVerified) {
    throw new ApiError(400, 'Email is already verified');
  }

  const { emailSent } = await issueAndSendOtp(user, language || user.preferredLanguage);

  return {
    message: emailSent
      ? 'A new verification code has been sent'
      : 'A new verification code was created. SMTP is not configured — check the backend console.',
    emailSent,
  };
}

async function login({ email, password }) {
  const user = await userRepository.findByEmailWithPassword(email);
  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const match = await user.comparePassword(password);
  if (!match) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.role === ROLES.ADMIN || !PUBLIC_ROLES.includes(user.role)) {
    throw new ApiError(401, 'Invalid credentials');
  }

  if (!user.emailVerified || user.status === USER_STATUS.PENDING_EMAIL) {
    throw new ApiError(403, 'Please verify your email');
  }

  if (user.status === USER_STATUS.BANNED || user.status === USER_STATUS.BLOCKED) {
    throw new ApiError(403, 'This account has been suspended');
  }

  if (user.status === USER_STATUS.REJECTED) {
    throw new ApiError(403, 'This account has been rejected');
  }

  if (user.status === USER_STATUS.INACTIVE) {
    throw new ApiError(403, 'This account is inactive');
  }

  if (!user.role) {
    throw new ApiError(403, 'Account is missing a role');
  }

  await syncUserProfileStatus(user);
  const token = signToken(user);
  return { token, user: user.toPublic() };
}

async function logout(userId) {
  await userRepository.incrementTokenVersion(userId);
  return { loggedOut: true };
}

async function assertResetOtp(user, code) {
  if (!user.resetPasswordToken) {
    throw new ApiError(400, 'No reset code. Please request a new one');
  }

  if (!user.resetPasswordExpire || user.resetPasswordExpire.getTime() < Date.now()) {
    throw new ApiError(400, 'Reset code has expired');
  }

  if ((user.resetPasswordAttempts || 0) >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, 'Too many incorrect reset codes. Request a new code later');
  }

  if (!codesMatch(code, user.resetPasswordToken, 'reset')) {
    const attempt = await userRepository.incrementOtpAttempts({
      userId: user._id,
      kind: 'reset',
      codeHash: user.resetPasswordToken,
      now: new Date(),
      maxAttempts: OTP_MAX_ATTEMPTS,
    });
    if (!attempt || attempt.resetPasswordAttempts >= OTP_MAX_ATTEMPTS) {
      throw new ApiError(429, 'Too many incorrect reset codes. Request a new code later');
    }
    throw new ApiError(400, 'Invalid reset code');
  }
}

async function forgotPassword({ email }) {
  const generic = { message: 'A reset code has been sent to your email' };
  const user = await userRepository.findByEmailForReset(email);
  if (!user) {
    return { ...generic, emailSent: true };
  }

  const otp = generateOtp();
  const sentAt = new Date();
  const issued = await userRepository.issueResetPasswordOtp({
    userId: user._id,
    codeHash: hashOtp('reset', otp),
    expiresAt: new Date(sentAt.getTime() + OTP_TTL_MS),
    sentAt,
    cooldownBefore: new Date(sentAt.getTime() - OTP_RESEND_COOLDOWN_MS),
  });
  if (!issued) return { ...generic, emailSent: true };

  try {
    const result = await emailProvider.sendResetPasswordEmail({
      to: user.email,
      name: user.fullName || user.name,
      otp,
    });
    if (result.skipped) {
      return {
        message: 'A reset code has been created. SMTP is not configured — check the backend console.',
        emailSent: false,
      };
    }
    return { ...generic, emailSent: true };
  } catch (err) {
    console.error('[email] reset send failed:', err.message);
    if (emailProvider.isSmtpConfigured()) {
      throw new ApiError(503, 'Could not send reset email. Please try again.');
    }
    return { ...generic, emailSent: false };
  }
}

async function verifyResetCode({ email, code }) {
  const user = await userRepository.findByEmailForReset(email);
  if (!user) {
    throw new ApiError(404, 'Account not found');
  }

  await assertResetOtp(user, code);

  return { message: 'Reset code is valid' };
}

async function resetPassword({ email, code, newPassword }) {
  const user = await userRepository.findByEmailForReset(email);
  if (!user) {
    throw new ApiError(404, 'Account not found');
  }

  await assertResetOtp(user, code);

  const consumed = await userRepository.consumeResetPasswordOtp({
    userId: user._id,
    codeHash: user.resetPasswordToken,
    now: new Date(),
    maxAttempts: OTP_MAX_ATTEMPTS,
  });
  if (!consumed) {
    throw new ApiError(409, 'Reset code expired or was already used');
  }

  // Plaintext — pre-save hook hash bcrypt.
  user.password = newPassword;
  user.resetPasswordToken = '';
  user.resetPasswordExpire = null;
  user.resetPasswordAttempts = 0;
  await userRepository.save(user);
  await userRepository.incrementTokenVersion(user._id);

  return { message: 'Password has been reset' };
}

module.exports = {
  register,
  verifyEmail,
  resendCode,
  login,
  logout,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  signToken,
};
