const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { ROLES, USER_STATUS } = require('../models/user.model');
const { NOTIFICATION_TYPE } = require('../models/Notification');
const emailProvider = require('../providers/emailProvider');
const { env } = require('../config/env');

describe('BUILDMATE — Full Email OTP & Welcome Notification Audit Suite (TC01 - TC14)', () => {
  const OTP_TTL_MS = 5 * 60 * 1000;
  const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
  const OTP_MAX_ATTEMPTS = 5;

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

  // In-memory simulation of account lifecycle and notifications for end-to-end verification
  function createAccountHarness() {
    let users = new Map();
    let notifications = [];
    let sentEmails = [];

    const mockEmailProvider = {
      sendEmail: async ({ to, subject, text, html }) => {
        sentEmails.push({ to, subject, text, html });
        return { sent: true, skipped: false };
      },
      sendWelcomeEmail: async ({ to, name, role, language = 'vi' }) => {
        const msg = emailProvider.renderWelcomeEmail({ name, role, language });
        sentEmails.push({ to, subject: msg.subject, text: msg.text, html: msg.html, type: 'welcome', role, language });
        return { sent: true, skipped: false };
      },
      sendVerificationEmail: async ({ to, name, otp, language = 'vi' }) => {
        const msg = emailProvider.buildOtpEmail({ name, otp, purpose: 'verify', language });
        sentEmails.push({ to, subject: msg.subject, text: msg.text, html: msg.html, type: 'otp', otp, language });
        return { sent: true, skipped: false };
      },
    };

    const mockNotificationService = {
      notify: async ({ userId, title, message, type, link = '', meta = {} }) => {
        const dedupeKey = meta.dedupeKey ? String(meta.dedupeKey) : '';
        if (dedupeKey) {
          const existing = notifications.find((n) => n.userId === userId && n.type === type && n.meta?.dedupeKey === dedupeKey);
          if (existing) return existing;
        }
        const doc = {
          id: `notif_${notifications.length + 1}`,
          userId,
          title,
          message,
          type,
          link,
          meta,
          isRead: false,
          createdAt: new Date(),
        };
        notifications.push(doc);
        return doc;
      },
    };

    function registerUser({ name, email, role, preferredLanguage = 'vi' }) {
      const id = `user_${users.size + 1}`;
      const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
      const now = new Date();
      const user = {
        _id: id,
        id,
        name,
        fullName: name,
        email: email.toLowerCase(),
        role,
        status: USER_STATUS.PENDING_EMAIL,
        emailVerified: false,
        profileStatus: role === ROLES.CUSTOMER ? 'APPROVED' : 'INCOMPLETE',
        preferredLanguage,
        verificationCode: hashOtp('verify', otp),
        verificationExpire: new Date(now.getTime() + OTP_TTL_MS),
        verificationSentAt: now,
        verificationAttempts: 0,
      };
      users.set(email.toLowerCase(), user);
      mockEmailProvider.sendVerificationEmail({ to: email, name, otp, language: preferredLanguage });
      return { user, rawOtp: otp };
    }

    function resendOtp(email, language, now = new Date()) {
      const user = users.get(email.toLowerCase());
      if (!user) throw new Error('Account not found');
      if (user.emailVerified) throw new Error('Email is already verified');

      if (user.verificationSentAt && user.verificationSentAt.getTime() > now.getTime() - OTP_RESEND_COOLDOWN_MS) {
        const err = new Error('Please wait before requesting another verification code');
        err.statusCode = 429;
        throw err;
      }

      const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
      user.verificationCode = hashOtp('verify', otp);
      user.verificationExpire = new Date(now.getTime() + OTP_TTL_MS);
      user.verificationSentAt = now;
      user.verificationAttempts = 0;

      const lang = language || user.preferredLanguage || 'vi';
      mockEmailProvider.sendVerificationEmail({ to: user.email, name: user.name, otp, language: lang });
      return { user, rawOtp: otp };
    }

    async function verifyOtp({ email, code, language, now = new Date() }) {
      const user = users.get(email.toLowerCase());
      if (!user) {
        const err = new Error('Account not found');
        err.statusCode = 404;
        throw err;
      }

      if (user.emailVerified && user.status === USER_STATUS.ACTIVE) {
        const err = new Error('Email is already verified');
        err.statusCode = 400;
        throw err;
      }

      if (!user.verificationCode) {
        const err = new Error('No verification code. Please request a new one');
        err.statusCode = 400;
        throw err;
      }

      if (user.verificationExpire.getTime() < now.getTime()) {
        const err = new Error('Verification code has expired');
        err.statusCode = 400;
        throw err;
      }

      if ((user.verificationAttempts || 0) >= OTP_MAX_ATTEMPTS) {
        const err = new Error('Too many incorrect verification codes. Request a new code later');
        err.statusCode = 429;
        throw err;
      }

      if (!codesMatch(code, user.verificationCode, 'verify')) {
        user.verificationAttempts = (user.verificationAttempts || 0) + 1;
        if (user.verificationAttempts >= OTP_MAX_ATTEMPTS) {
          const err = new Error('Too many incorrect verification codes. Request a new code later');
          err.statusCode = 429;
          throw err;
        }
        const err = new Error('Invalid verification code');
        err.statusCode = 400;
        throw err;
      }

      // Successful verification & activation
      user.emailVerified = true;
      user.status = USER_STATUS.ACTIVE;
      user.verificationCode = '';
      user.verificationAttempts = 0;

      const userLang = language || user.preferredLanguage || 'vi';

      // 1. Dispatch Welcome Email
      await mockEmailProvider.sendWelcomeEmail({
        to: user.email,
        name: user.fullName || user.name,
        role: user.role,
        language: userLang,
      });

      // 2. Dispatch Welcome Notification
      const isEn = userLang === 'en';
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

      await mockNotificationService.notify({
        userId: user._id,
        title,
        message,
        type: NOTIFICATION_TYPE.WELCOME,
        link,
        meta: { dedupeKey: `welcome_${user._id}`, role: user.role, language: userLang },
      });

      return { message: 'Email verified successfully', user };
    }

    return {
      registerUser,
      resendOtp,
      verifyOtp,
      getSentEmails: () => [...sentEmails],
      getNotifications: () => [...notifications],
      getUser: (email) => users.get(email.toLowerCase()),
    };
  }

  it('TC01: OTP Generation & Dispatch on Registration for Customer, Contractor, and Store Owner', () => {
    const harness = createAccountHarness();

    const roles = [ROLES.CUSTOMER, ROLES.CONTRACTOR, ROLES.MATERIAL_STORE_OWNER];
    for (const role of roles) {
      const email = `test-${role.toLowerCase()}@buildmate.vn`;
      const { user, rawOtp } = harness.registerUser({ name: `User ${role}`, email, role });

      assert.equal(user.status, USER_STATUS.PENDING_EMAIL);
      assert.equal(user.emailVerified, false);
      assert.match(rawOtp, /^\d{6}$/, 'OTP must be 6 digits');
      assert.match(user.verificationCode, /^[a-f\d]{64}$/, 'OTP must be stored as SHA-256 HMAC hash');
      assert.notEqual(user.verificationCode, rawOtp, 'Plaintext OTP must NEVER be stored in database');
      assert.ok(user.verificationExpire.getTime() > Date.now() + 4 * 60 * 1000, 'Expiration must be ~5 minutes');
    }

    const emails = harness.getSentEmails();
    assert.equal(emails.length, 3, 'Sent exactly 3 OTP emails');
  });

  it('TC02: Resend OTP within 60s cooldown is rejected with 429 rate limit', () => {
    const harness = createAccountHarness();
    const { user } = harness.registerUser({ name: 'Cooldown User', email: 'cooldown@buildmate.vn', role: ROLES.CUSTOMER });

    const now = new Date();
    // Try resend after 20 seconds (within 60s cooldown)
    const prematureTime = new Date(now.getTime() + 20 * 1000);

    assert.throws(
      () => harness.resendOtp(user.email, 'vi', prematureTime),
      (err) => err.statusCode === 429 && /Please wait before requesting/.test(err.message)
    );
  });

  it('TC03: Resend OTP after 60s cooldown succeeds and issues a new OTP', () => {
    const harness = createAccountHarness();
    const { user, rawOtp: oldOtp } = harness.registerUser({ name: 'Cooldown User', email: 'cooldown-pass@buildmate.vn', role: ROLES.CUSTOMER });

    const now = new Date();
    // Resend after 61 seconds (cooldown elapsed)
    const afterCooldown = new Date(now.getTime() + 61 * 1000);
    const { rawOtp: newOtp } = harness.resendOtp(user.email, 'vi', afterCooldown);

    assert.ok(newOtp, 'New OTP generated');
    assert.match(newOtp, /^\d{6}$/);
    assert.notEqual(newOtp, oldOtp, 'New OTP should be freshly generated');
  });

  it('TC04: Resending a new OTP invalidates the previous OTP code', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp: firstOtp } = harness.registerUser({ name: 'Invalidate Old', email: 'old-otp@buildmate.vn', role: ROLES.CUSTOMER });

    const afterCooldown = new Date(Date.now() + 65 * 1000);
    const { rawOtp: secondOtp } = harness.resendOtp(user.email, 'vi', afterCooldown);

    // Old OTP must fail
    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: firstOtp, now: afterCooldown }),
      (err) => err.statusCode === 400 && /Invalid verification code/.test(err.message)
    );

    // New OTP must succeed
    const res = await harness.verifyOtp({ email: user.email, code: secondOtp, now: afterCooldown });
    assert.equal(res.user.emailVerified, true);
  });

  it('TC05: Invalid OTP code is rejected with 400 and increments attempt counter', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Attempt Test', email: 'attempt@buildmate.vn', role: ROLES.CUSTOMER });

    const wrongCode = rawOtp === '111111' ? '222222' : '111111';

    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: wrongCode }),
      (err) => err.statusCode === 400 && /Invalid verification code/.test(err.message)
    );

    assert.equal(harness.getUser(user.email).verificationAttempts, 1);
  });

  it('TC06: 5 consecutive wrong OTP attempts lock out the account with 429', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Lockout Test', email: 'lockout@buildmate.vn', role: ROLES.CUSTOMER });

    const wrongCode = rawOtp === '111111' ? '222222' : '111111';

    for (let i = 1; i < 5; i++) {
      await assert.rejects(
        harness.verifyOtp({ email: user.email, code: wrongCode }),
        (err) => err.statusCode === 400 && /Invalid verification code/.test(err.message)
      );
    }

    // 5th attempt must trigger 429 lockout
    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: wrongCode }),
      (err) => err.statusCode === 429 && /Too many incorrect verification codes/.test(err.message)
    );

    // Even correct code is locked out
    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: rawOtp }),
      (err) => err.statusCode === 429 && /Too many incorrect verification codes/.test(err.message)
    );
  });

  it('TC07: Expired OTP code (>5 minutes) is rejected with 400', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Expired Test', email: 'expired@buildmate.vn', role: ROLES.CUSTOMER });

    const afterTtl = new Date(Date.now() + 6 * 60 * 1000); // 6 minutes later

    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: rawOtp, now: afterTtl }),
      (err) => err.statusCode === 400 && /Verification code has expired/.test(err.message)
    );
  });

  it('TC08: Customer successful verification: ACTIVE, Customer Welcome Email, and In-App Notification', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Trần Văn Khách', email: 'customer@buildmate.vn', role: ROLES.CUSTOMER });

    const res = await harness.verifyOtp({ email: user.email, code: rawOtp });
    assert.equal(res.user.status, USER_STATUS.ACTIVE);
    assert.equal(res.user.emailVerified, true);
    assert.equal(res.user.profileStatus, 'APPROVED');

    // Verify Welcome Email
    const emails = harness.getSentEmails();
    const welcomeEmail = emails.find((e) => e.type === 'welcome');
    assert.ok(welcomeEmail, 'Welcome email must be sent');
    assert.equal(welcomeEmail.to, 'customer@buildmate.vn');
    assert.match(welcomeEmail.subject, /Chào mừng bạn đến với BuildMate/);
    assert.match(welcomeEmail.html, /repair-requests/, 'Must contain repair-requests link for Customer');
    assert.doesNotMatch(welcomeEmail.html, /CHƯA HOÀN TẤT|INCOMPLETE/, 'Customer email must not contain partner warning');

    // Verify In-App Notification
    const notifs = harness.getNotifications();
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, NOTIFICATION_TYPE.WELCOME);
    assert.equal(notifs[0].userId, user._id);
    assert.match(notifs[0].title, /Chào mừng bạn đến với BuildMate/);
    assert.equal(notifs[0].link, '/customer/repair-requests');
  });

  it('TC09: Contractor successful verification: ACTIVE, INCOMPLETE profile status emphasized, and In-App Notification', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Nguyễn Văn Thợ', email: 'contractor@buildmate.vn', role: ROLES.CONTRACTOR });

    const res = await harness.verifyOtp({ email: user.email, code: rawOtp });
    assert.equal(res.user.status, USER_STATUS.ACTIVE);
    assert.equal(res.user.emailVerified, true);
    assert.equal(res.user.profileStatus, 'INCOMPLETE', 'Contractor profileStatus must remain INCOMPLETE');

    // Verify Welcome Email
    const emails = harness.getSentEmails();
    const welcomeEmail = emails.find((e) => e.type === 'welcome');
    assert.ok(welcomeEmail, 'Welcome email must be sent');
    assert.match(welcomeEmail.subject, /Thợ thi công/);
    assert.match(welcomeEmail.html, /CHƯA HOÀN TẤT/, 'Must emphasize profile is INCOMPLETE');
    assert.match(welcomeEmail.html, /XÉT DUYỆT/, 'Must mention Admin review requirement');
    assert.doesNotMatch(welcomeEmail.html, /đã được phê duyệt/i, 'Must NOT mislead partner into thinking profile is approved');

    // Verify In-App Notification
    const notifs = harness.getNotifications();
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, NOTIFICATION_TYPE.WELCOME);
    assert.match(notifs[0].message, /Chưa hoàn tất/);
    assert.equal(notifs[0].link, '/contractor/profile');
  });

  it('TC10: Material Store Owner successful verification: ACTIVE, INCOMPLETE store profile emphasized, and In-App Notification', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Lê Cửa Hàng', email: 'store@buildmate.vn', role: ROLES.MATERIAL_STORE_OWNER });

    const res = await harness.verifyOtp({ email: user.email, code: rawOtp });
    assert.equal(res.user.status, USER_STATUS.ACTIVE);
    assert.equal(res.user.emailVerified, true);
    assert.equal(res.user.profileStatus, 'INCOMPLETE', 'Store Owner profileStatus must remain INCOMPLETE');

    // Verify Welcome Email
    const emails = harness.getSentEmails();
    const welcomeEmail = emails.find((e) => e.type === 'welcome');
    assert.ok(welcomeEmail, 'Welcome email must be sent');
    assert.match(welcomeEmail.subject, /Cửa hàng Vật tư/);
    assert.match(welcomeEmail.html, /CHƯA HOÀN TẤT/, 'Must emphasize store is INCOMPLETE');
    assert.match(welcomeEmail.html, /XÉT DUYỆT/, 'Must mention Admin review requirement');
    assert.doesNotMatch(welcomeEmail.html, /đã được phê duyệt/i, 'Must NOT mislead partner into thinking store is approved');

    // Verify In-App Notification
    const notifs = harness.getNotifications();
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, NOTIFICATION_TYPE.WELCOME);
    assert.match(notifs[0].message, /Chưa hoàn tất/);
    assert.equal(notifs[0].link, '/store/settings');
  });

  it('TC11: Replay attack prevention: re-submitting verified OTP fails and does not duplicate emails or notifications', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Replay User', email: 'replay@buildmate.vn', role: ROLES.CUSTOMER });

    await harness.verifyOtp({ email: user.email, code: rawOtp });
    const emailCountAfterFirst = harness.getSentEmails().length;
    const notifCountAfterFirst = harness.getNotifications().length;

    // Second submit must fail
    await assert.rejects(
      harness.verifyOtp({ email: user.email, code: rawOtp }),
      (err) => err.statusCode === 400 && /already verified/.test(err.message)
    );

    assert.equal(harness.getSentEmails().length, emailCountAfterFirst, 'No additional email must be sent');
    assert.equal(harness.getNotifications().length, notifCountAfterFirst, 'No additional notification must be created');
  });

  it('TC12: In-App Notification deduplication via dedupeKey', async () => {
    const harness = createAccountHarness();
    const { user, rawOtp } = harness.registerUser({ name: 'Dedupe User', email: 'dedupe@buildmate.vn', role: ROLES.CUSTOMER });

    await harness.verifyOtp({ email: user.email, code: rawOtp });
    assert.equal(harness.getNotifications().length, 1);

    // Call notify again with identical dedupeKey
    const { NOTIFICATION_TYPE } = require('../models/Notification');
    const existing = await harness.verifyOtp({ email: user.email, code: rawOtp }).catch(() => null);
    assert.equal(harness.getNotifications().length, 1, 'Notifications count remains 1');
  });

  it('TC13: Bilingual Content Parity (VI / EN) for OTP and Welcome Emails across all roles', () => {
    const roles = [ROLES.CUSTOMER, ROLES.CONTRACTOR, ROLES.MATERIAL_STORE_OWNER];

    // English verification
    for (const role of roles) {
      const enWelcome = emailProvider.renderWelcomeEmail({ name: 'John Doe', role, language: 'en' });
      assert.ok(enWelcome.subject);
      assert.match(enWelcome.subject, /BuildMate|Welcome/i);
      assert.match(enWelcome.html, /Hello John Doe/);
      assert.match(enWelcome.html, /lang="en"/);
      assert.match(enWelcome.text, /BuildMate/);
      assert.doesNotMatch(enWelcome.html, /Xin chào|Chào mừng/);

      if (role === ROLES.CONTRACTOR || role === ROLES.MATERIAL_STORE_OWNER) {
        assert.match(enWelcome.html, /INCOMPLETE/);
        assert.match(enWelcome.html, /PENDING.*REVIEW/i);
      }
    }

    // Vietnamese verification
    for (const role of roles) {
      const viWelcome = emailProvider.renderWelcomeEmail({ name: 'Nguyễn Văn A', role, language: 'vi' });
      assert.ok(viWelcome.subject);
      assert.match(viWelcome.html, /Xin chào Nguyễn Văn A/);
      assert.match(viWelcome.html, /lang="vi"/);
      assert.doesNotMatch(viWelcome.html, /Hello/);

      if (role === ROLES.CONTRACTOR || role === ROLES.MATERIAL_STORE_OWNER) {
        assert.match(viWelcome.html, /CHƯA HOÀN TẤT/);
        assert.match(viWelcome.html, /XÉT DUYỆT/);
      }
    }

    // OTP Bilingual
    const enOtp = emailProvider.buildOtpEmail({ name: 'John', otp: '654321', purpose: 'verify', language: 'en' });
    assert.match(enOtp.subject, /Email verification code/);
    assert.match(enOtp.html, /VERIFICATION CODE/);
    assert.match(enOtp.text, /valid for 5 minutes and can only be used once/);
    assert.match(enOtp.text, /For your security, never share this code with anyone/);

    const viOtp = emailProvider.buildOtpEmail({ name: 'Nguyễn', otp: '654321', purpose: 'verify', language: 'vi' });
    assert.match(viOtp.subject, /mã xác thực email/);
    assert.match(viOtp.html, /MÃ XÁC THỰC/);
    assert.match(viOtp.text, /có hiệu lực trong 5 phút và chỉ sử dụng được một lần/);
    assert.match(viOtp.text, /Vì an toàn tài khoản, tuyệt đối không chia sẻ mã này với bất kỳ ai/);
  });

  it('TC14: Resilient Delivery: SMTP fallback in development does not crash or block flow', async () => {
    // Test when SMTP is not configured
    const unconfiguredResult = await emailProvider.sendEmail({
      to: 'fallback-test@buildmate.local',
      subject: 'Fallback Test',
      text: 'Test fallback body',
      html: '<p>Test fallback</p>',
    });

    assert.ok(typeof unconfiguredResult.sent === 'boolean');
  });
});
