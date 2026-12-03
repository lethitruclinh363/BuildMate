const nodemailer = require('nodemailer');

const { env } = require('../config/env');

let transporter = null;

function isSmtpConfigured() {
  const host = env.emailHost || env.smtpHost;
  const user = env.emailUser || env.smtpUser;
  const pass = env.emailPass || env.smtpPass;
  return Boolean(host && user && pass);
}

function resetTransporter() {
  transporter = null;
}

function getTransporter() {
  if (transporter) return transporter;

  if (!isSmtpConfigured()) return null;

  const port = Number(env.emailPort || env.smtpPort) || 587;
  const host = env.emailHost || env.smtpHost || 'smtp.gmail.com';
  const user = String(env.emailUser || env.smtpUser).trim();
  const pass = String(env.emailPass || env.smtpPass).replace(/\s/g, '');

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // false for 587 (uses STARTTLS)
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: true,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000,
  });

  return transporter;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function appOrigin() {
  const first = String(env.clientUrl || '')
    .split(',')
    .map((item) => item.trim())
    .find(Boolean);

  return (first || 'http://localhost:5173').replace(/\/$/, '');
}

function emailBrand(language) {
  if (language === 'en') {
    return {
      lang: 'en',
      tagline: 'LOCAL BUILDING PLATFORM',
      footer: 'BuildMate — Local Building Platform',
    };
  }

  return {
    lang: 'vi',
    tagline: 'HỆ ĐIỀU HÀNH XÂY DỰNG',
    footer: 'BuildMate — Hệ điều hành xây dựng',
  };
}

function buildMateEmailLayout({
  language = 'vi',
  title = 'BuildMate',
  preheader = '',
  contentHtml,
}) {
  const brand = emailBrand(language);
  const hidden = escapeHtml(preheader);

  return `<!DOCTYPE html>
<html lang="${brand.lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <title>${escapeHtml(title)}</title>
  </head>

  <body style="margin:0;padding:0;background:#f4efe6;font-family:Georgia,'Times New Roman',serif;-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
      ${hidden}
    </div>

    <table
      role="presentation"
      width="100%"
      cellspacing="0"
      cellpadding="0"
      style="background:#f4efe6;padding:24px 12px;"
    >
      <tr>
        <td align="center">
          <table
            role="presentation"
            width="100%"
            cellspacing="0"
            cellpadding="0"
            style="width:100%;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6dccb;"
          >
            <tr>
              <td style="background:#1b2a4a;padding:28px 24px;">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td
                      width="44"
                      height="44"
                      style="width:44px;height:44px;border-radius:12px;background:#c4783a;color:#1b2a4a;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;text-align:center;vertical-align:middle;line-height:44px;"
                    >
                      BM
                    </td>

                    <td style="padding-left:14px;vertical-align:middle;">
                      <h1
                        style="margin:0;color:#ffffff;font-size:26px;line-height:1.2;font-weight:700;"
                      >
                        BuildMate
                      </h1>

                      <p
                        style="margin:4px 0 0;color:#c4783a;letter-spacing:2px;font-size:11px;line-height:1.4;font-family:Arial,Helvetica,sans-serif;"
                      >
                        ${brand.tagline}
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td
                style="padding:28px 24px;color:#1b2a4a;font-size:16px;line-height:1.6;"
              >
                ${contentHtml}
              </td>
            </tr>

            <tr>
              <td
                style="background:#1b2a4a;padding:16px 24px;text-align:center;"
              >
                <p
                  style="margin:0;color:#c9c1b4;font-size:12px;line-height:1.5;font-family:Arial,Helvetica,sans-serif;"
                >
                  ${brand.footer}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function emailButton(href, label) {
  const safeHref = escapeHtml(href);
  const safeLabel = escapeHtml(label);

  return `<table
    role="presentation"
    cellspacing="0"
    cellpadding="0"
    style="margin:8px 0 20px;"
  >
    <tr>
      <td
        bgcolor="#1b2a4a"
        style="border-radius:999px;background:#1b2a4a;"
      >
        <a
          href="${safeHref}"
          style="display:inline-block;padding:14px 28px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;line-height:1.2;text-decoration:none;border-radius:999px;"
        >
          ${safeLabel}
        </a>
      </td>
    </tr>
  </table>`;
}

function otpEmailHtml({ name, otp, purpose = 'verify', language = 'vi' }) {
  const isEn = language === 'en';
  const displayName = escapeHtml(name || (isEn ? 'there' : 'bạn'));
  const isReset = purpose === 'reset';

  const title = isEn
    ? (isReset ? 'Reset password' : 'Email verification')
    : (isReset ? 'Đặt lại mật khẩu' : 'Xác thực email');

  const intro = isEn
    ? (isReset
        ? 'You (or someone else) requested a password reset for your <strong>BuildMate</strong> account. Use the code below. This code is valid for <strong>5 minutes</strong> and can only be used once.'
        : 'Thank you for registering with <strong>BuildMate</strong>. Use the code below to verify your email. This code is valid for <strong>5 minutes</strong> and can only be used once.')
    : (isReset
        ? 'Bạn (hoặc ai đó) đã yêu cầu đặt lại mật khẩu tài khoản <strong>BuildMate</strong>. Dùng mã bên dưới. Mã có hiệu lực trong <strong>5 phút</strong> và chỉ sử dụng được một lần.'
        : 'Cảm ơn bạn đã đăng ký tài khoản <strong>BuildMate</strong>. Dùng mã bên dưới để xác thực email. Mã có hiệu lực trong <strong>5 phút</strong> và chỉ sử dụng được một lần.');

  const label = isEn
    ? (isReset ? 'PASSWORD RESET CODE' : 'VERIFICATION CODE')
    : (isReset ? 'MÃ ĐẶT LẠI MẬT KHẨU' : 'MÃ XÁC THỰC');

  const note = isEn
    ? 'For your security, never share this code with anyone.'
    : 'Vì an toàn tài khoản, tuyệt đối không chia sẻ mã này với bất kỳ ai.';

  const safeOtp = escapeHtml(otp);

  return buildMateEmailLayout({
    language: isEn ? 'en' : 'vi',
    title: `BuildMate ${title}`,
    preheader: `${label} ${otp}`,

    contentHtml: `
      <p
        style="margin:0 0 12px;color:#1b2a4a;font-size:18px;"
      >
        ${isEn ? 'Hello' : 'Xin chào'} ${displayName},
      </p>

      <p
        style="margin:0 0 24px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        ${intro}
      </p>

      <table
        role="presentation"
        width="100%"
        cellspacing="0"
        cellpadding="0"
      >
        <tr>
          <td
            align="center"
            style="background:#f7f1e8;border-radius:12px;padding:20px 12px;border:1px dashed #c4783a;"
          >
            <p
              style="margin:0 0 6px;color:#6b6258;font-size:12px;letter-spacing:2px;font-family:Arial,Helvetica,sans-serif;"
            >
              ${label}
            </p>

            <p
              style="margin:0;font-family:Consolas,Monaco,monospace;font-size:32px;letter-spacing:8px;color:#1b2a4a;font-weight:700;line-height:1.2;"
            >
              ${safeOtp}
            </p>
          </td>
        </tr>
      </table>

      <p
        style="margin:24px 0 0;color:#6b6258;font-size:13px;line-height:1.5;"
      >
        ${note}
      </p>
    `,
  });
}

function buildOtpEmail({ name, otp, purpose = 'verify', language = 'vi' }) {
  const isEn = language === 'en';
  const isReset = purpose === 'reset';

  const safetyNotice = isEn
    ? 'For your security, never share this code with anyone.'
    : 'Vì an toàn tài khoản, tuyệt đối không chia sẻ mã này với bất kỳ ai.';

  const subject = isEn
    ? (isReset ? 'BuildMate — Password reset code' : 'BuildMate — Email verification code')
    : (isReset ? 'BuildMate — mã đặt lại mật khẩu' : 'BuildMate — mã xác thực email');

  const text = isEn
    ? (isReset
        ? `BuildMate\n\nHello ${name || ''},\nPassword reset code: ${otp}\nThe code is valid for 5 minutes and can only be used once.\n\n${safetyNotice}`
        : `BuildMate\n\nHello ${name || ''},\nYour verification code is: ${otp}\nThe code is valid for 5 minutes and can only be used once.\n\n${safetyNotice}`)
    : (isReset
        ? `BuildMate\n\nXin chào ${name || ''},\nMã đặt lại mật khẩu: ${otp}\nMã có hiệu lực trong 5 phút và chỉ sử dụng được một lần.\n\n${safetyNotice}`
        : `BuildMate\n\nXin chào ${name || ''},\nMã xác thực của bạn là: ${otp}\nMã có hiệu lực trong 5 phút và chỉ sử dụng được một lần.\n\n${safetyNotice}`);

  return {
    subject,
    html: otpEmailHtml({ name, otp, purpose, language }),
    text,
  };
}

function renderPartnerApprovalEmail({ name, language }) {
  const english = language === 'en';

  const displayName = escapeHtml(
    name || (english ? 'there' : 'bạn')
  );

  const loginUrl = `${appOrigin()}/login`;

  const subject = english
    ? 'Congratulations! Your BuildMate Partner Account Has Been Approved'
    : 'Chúc mừng! Hồ sơ đối tác BuildMate của bạn đã được phê duyệt';

  const text = english
    ? `Hello ${name || ''},

Congratulations!

Your BuildMate partner application has been approved.

You are now an official BuildMate partner.

You can sign in to complete your profile, manage your services, and start connecting with customers.

Sign in: ${loginUrl}

Thank you for joining BuildMate.
BuildMate — Local Building Platform`
    : `Xin chào ${name || ''},

Chúc mừng bạn!

Hồ sơ đối tác của bạn đã được BuildMate xét duyệt thành công.

Từ bây giờ, bạn đã trở thành đối tác chính thức của BuildMate và có thể sử dụng các chức năng dành cho đối tác trên nền tảng.

Bạn có thể đăng nhập để hoàn thiện hồ sơ, quản lý dịch vụ và bắt đầu kết nối với khách hàng.

Đăng nhập: ${loginUrl}

Cảm ơn bạn đã đồng hành cùng BuildMate.
BuildMate — Hệ điều hành xây dựng`;

  const contentHtml = english
    ? `
      <p
        style="margin:0 0 12px;color:#1b2a4a;font-size:18px;"
      >
        Hello ${displayName},
      </p>

      <p
        style="margin:0 0 8px;color:#1b2a4a;font-size:22px;line-height:1.3;"
      >
        Congratulations!
      </p>

      <p
        style="margin:0 0 12px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        Your BuildMate partner application has been approved.
      </p>

      <p
        style="margin:0 0 12px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        You are now an official BuildMate partner.
      </p>

      <p
        style="margin:0 0 20px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        You can sign in to complete your profile, manage your services, and start connecting with customers.
      </p>

      ${emailButton(loginUrl, 'Sign in to BuildMate →')}

      <p
        style="margin:0;color:#6b6258;font-size:13px;line-height:1.5;"
      >
        Thank you for joining BuildMate.
      </p>
    `
    : `
      <p
        style="margin:0 0 12px;color:#1b2a4a;font-size:18px;"
      >
        Xin chào ${displayName},
      </p>

      <p
        style="margin:0 0 8px;color:#1b2a4a;font-size:22px;line-height:1.3;"
      >
        Chúc mừng bạn!
      </p>

      <p
        style="margin:0 0 12px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        Hồ sơ đối tác của bạn đã được BuildMate xét duyệt thành công.
      </p>

      <p
        style="margin:0 0 12px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        Từ bây giờ, bạn đã trở thành đối tác chính thức của BuildMate và có thể sử dụng các chức năng dành cho đối tác trên nền tảng.
      </p>

      <p
        style="margin:0 0 20px;color:#4a4453;font-size:15px;line-height:1.6;"
      >
        Bạn có thể đăng nhập để hoàn thiện hồ sơ, quản lý dịch vụ và bắt đầu kết nối với khách hàng.
      </p>

      ${emailButton(loginUrl, 'Đăng nhập vào BuildMate →')}

      <p
        style="margin:0;color:#6b6258;font-size:13px;line-height:1.5;"
      >
        Cảm ơn bạn đã đồng hành cùng BuildMate.
      </p>
    `;

  return {
    subject,
    text,
    html: buildMateEmailLayout({
      language: english ? 'en' : 'vi',
      title: subject,
      preheader: english
        ? 'Your BuildMate partner application has been approved.'
        : 'Hồ sơ đối tác của bạn đã được phê duyệt.',
      contentHtml,
    }),
  };
}

function renderWelcomeEmail({ name, role, language = 'vi' }) {
  const isEn = language === 'en';
  const displayName = escapeHtml(name || (isEn ? 'there' : 'bạn'));
  const origin = appOrigin();
  const loginUrl = `${origin}/login`;

  if (role === 'CONTRACTOR') {
    const subject = isEn
      ? 'BuildMate — Account Activated & Contractor Profile Incomplete'
      : 'BuildMate — Kích hoạt tài khoản & Hoàn tất hồ sơ Thợ thi công';

    const text = isEn
      ? `BuildMate\n\nHello ${name || ''},\n\nYour BuildMate account has been verified successfully.\n\nPROFILE STATUS: INCOMPLETE (Pending Review)\nImportant Notice: Your account is verified, but your contractor profile is not yet approved for live operations. Please sign in to complete your trade skills, certifications/portfolio, and operating areas. Once submitted, the BuildMate Admin Team will review your application before you can accept job requests and submit quotations.\n\nSign in: ${loginUrl}\n\nBuildMate — Local Building Platform`
      : `BuildMate\n\nXin chào ${name || ''},\n\nEmail tài khoản BuildMate của bạn đã được xác thực thành công.\n\nTRẠNG THÁI HỒ SƠ: CHƯA HOÀN TẤT (INCOMPLETE) — ĐANG CHỜ XÉT DUYỆT\nLưu ý quan trọng: Tài khoản của bạn đã được tạo thành công nhưng hồ sơ năng lực thợ thi công chưa được kích hoạt để nhận việc. Vui lòng đăng nhập để hoàn tất thông tin tay nghề, chứng chỉ/portfolio và khu vực hoạt động. Sau khi hoàn tất, Ban Quản trị BuildMate sẽ xét duyệt trước khi bạn có thể nhận yêu cầu và gửi báo giá.\n\nĐăng nhập: ${loginUrl}\n\nBuildMate — Hệ điều hành xây dựng`;

    const contentHtml = isEn
      ? `
        <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
          Hello ${displayName},
        </p>
        <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
          Your BuildMate account email has been verified successfully!
        </p>
        <div style="margin:0 0 20px;padding:16px 20px;background:#fff8f0;border-left:4px solid #c4783a;border-radius:8px;">
          <p style="margin:0 0 6px;color:#c4783a;font-size:12px;letter-spacing:1.5px;font-weight:700;font-family:Arial,Helvetica,sans-serif;">
            PROFILE STATUS: INCOMPLETE (PENDING ADMIN REVIEW)
          </p>
          <p style="margin:0;color:#5a4a3a;font-size:14px;line-height:1.6;">
            <strong>Important notice:</strong> Your email is verified, but your contractor profile is not yet approved for live operations. Please sign in to complete your trade services, certifications, portfolio, and operating coverage. Once submitted, our Admin Team will review your application before you can receive job requests and send quotes.
          </p>
        </div>
        ${emailButton(loginUrl, 'Sign In & Complete Profile →')}
        <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
          Thank you for partnering with BuildMate.
        </p>
      `
      : `
        <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
          Xin chào ${displayName},
        </p>
        <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
          Email tài khoản BuildMate của bạn đã được xác thực thành công!
        </p>
        <div style="margin:0 0 20px;padding:16px 20px;background:#fff8f0;border-left:4px solid #c4783a;border-radius:8px;">
          <p style="margin:0 0 6px;color:#c4783a;font-size:12px;letter-spacing:1.5px;font-weight:700;font-family:Arial,Helvetica,sans-serif;">
            TRẠNG THÁI HỒ SƠ: CHƯA HOÀN TẤT (CHỜ BAN QUẢN TRỊ XÉT DUYỆT)
          </p>
          <p style="margin:0;color:#5a4a3a;font-size:14px;line-height:1.6;">
            <strong>Lưu ý quan trọng:</strong> Tài khoản của bạn đã được tạo nhưng hồ sơ năng lực thợ thi công chưa được kích hoạt để nhận việc. Vui lòng đăng nhập để hoàn tất thông tin tay nghề, chứng chỉ hành nghề, portfolio và khu vực hoạt động. Ban Quản trị BuildMate sẽ xét duyệt hồ sơ trước khi bạn có thể nhận yêu cầu và gửi báo giá cho khách hàng.
          </p>
        </div>
        ${emailButton(loginUrl, 'Đăng nhập & Hoàn thiện hồ sơ →')}
        <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
          Cảm ơn bạn đã lựa chọn hợp tác cùng BuildMate.
        </p>
      `;

    return {
      subject,
      text,
      html: buildMateEmailLayout({
        language: isEn ? 'en' : 'vi',
        title: subject,
        preheader: isEn
          ? 'Your email is verified. Please complete your profile for Admin review.'
          : 'Email đã xác thực. Vui lòng hoàn tất hồ sơ để chờ xét duyệt.',
        contentHtml,
      }),
    };
  }

  if (role === 'MATERIAL_STORE_OWNER') {
    const subject = isEn
      ? 'BuildMate — Account Activated & Store Profile Incomplete'
      : 'BuildMate — Kích hoạt tài khoản & Hoàn tất hồ sơ Cửa hàng Vật tư';

    const text = isEn
      ? `BuildMate\n\nHello ${name || ''},\n\nYour BuildMate account has been verified successfully.\n\nPROFILE STATUS: INCOMPLETE (Pending Review)\nImportant Notice: Your account is verified, but your material store is not yet listed publicly. Please sign in to update your store details, business address, hotline, and material catalog. The BuildMate Admin Team will review your store details before activating quotation requests.\n\nSign in: ${loginUrl}\n\nBuildMate — Local Building Platform`
      : `BuildMate\n\nXin chào ${name || ''},\n\nEmail tài khoản BuildMate của bạn đã được xác thực thành công.\n\nTRẠNG THÁI HỒ SƠ: CHƯA HOÀN TẤT (INCOMPLETE) — ĐANG CHỜ XÉT DUYỆT\nLưu ý quan trọng: Tài khoản của bạn đã được tạo nhưng cửa hàng vật tư chưa được hiển thị công khai. Vui lòng đăng nhập để cập nhật thông tin cửa hàng, địa chỉ kinh doanh, hotline và danh mục vật tư. Ban Quản trị BuildMate sẽ xét duyệt thông tin trước khi kích hoạt tính năng nhận yêu cầu báo giá vật liệu.\n\nĐăng nhập: ${loginUrl}\n\nBuildMate — Hệ điều hành xây dựng`;

    const contentHtml = isEn
      ? `
        <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
          Hello ${displayName},
        </p>
        <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
          Your BuildMate store account email has been verified successfully!
        </p>
        <div style="margin:0 0 20px;padding:16px 20px;background:#fff8f0;border-left:4px solid #c4783a;border-radius:8px;">
          <p style="margin:0 0 6px;color:#c4783a;font-size:12px;letter-spacing:1.5px;font-weight:700;font-family:Arial,Helvetica,sans-serif;">
            STORE STATUS: INCOMPLETE (PENDING ADMIN REVIEW)
          </p>
          <p style="margin:0;color:#5a4a3a;font-size:14px;line-height:1.6;">
            <strong>Important notice:</strong> Your store account is created, but your store is not yet active or listed publicly. Please sign in to complete your store profile, business address, hotline, and product catalog. Our Admin Team will review your store details before enabling material quotation requests from customers and contractors.
          </p>
        </div>
        ${emailButton(loginUrl, 'Sign In & Complete Store Profile →')}
        <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
          Thank you for partnering with BuildMate.
        </p>
      `
      : `
        <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
          Xin chào ${displayName},
        </p>
        <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
          Email tài khoản BuildMate của bạn đã được xác thực thành công!
        </p>
        <div style="margin:0 0 20px;padding:16px 20px;background:#fff8f0;border-left:4px solid #c4783a;border-radius:8px;">
          <p style="margin:0 0 6px;color:#c4783a;font-size:12px;letter-spacing:1.5px;font-weight:700;font-family:Arial,Helvetica,sans-serif;">
            TRẠNG THÁI CỬA HÀNG: CHƯA HOÀN TẤT (CHỜ BAN QUẢN TRỊ XÉT DUYỆT)
          </p>
          <p style="margin:0;color:#5a4a3a;font-size:14px;line-height:1.6;">
            <strong>Lưu ý quan trọng:</strong> Tài khoản cửa hàng đã được tạo nhưng thông tin chưa được kích hoạt công khai trên nền tảng. Vui lòng đăng nhập để cập nhật địa chỉ kinh doanh, hotline, danh mục vật tư và bảng giá. Ban Quản trị BuildMate sẽ xét duyệt thông tin trước khi mở tính năng tiếp nhận yêu cầu báo giá vật liệu.
          </p>
        </div>
        ${emailButton(loginUrl, 'Đăng nhập & Cập nhật cửa hàng →')}
        <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
          Cảm ơn bạn đã lựa chọn hợp tác cùng BuildMate.
        </p>
      `;

    return {
      subject,
      text,
      html: buildMateEmailLayout({
        language: isEn ? 'en' : 'vi',
        title: subject,
        preheader: isEn
          ? 'Your email is verified. Please complete your store profile for Admin review.'
          : 'Email đã xác thực. Vui lòng cập nhật cửa hàng để chờ xét duyệt.',
        contentHtml,
      }),
    };
  }

  // CUSTOMER (default)
  const customerRequestsUrl = `${origin}/customer/repair-requests`;
  const subject = isEn
    ? 'Welcome to BuildMate — Account Activated!'
    : 'Chào mừng bạn đến với BuildMate — Tài khoản đã kích hoạt!';

  const text = isEn
    ? `BuildMate\n\nHello ${name || ''},\n\nCongratulations! Your BuildMate account has been verified and activated successfully.\n\nYou can now submit repair requests, explore trusted local contractors, and order construction materials with transparent pricing and milestone escrow protection.\n\nGet Started: ${customerRequestsUrl}\n\nBuildMate — Local Building Platform`
    : `BuildMate\n\nXin chào ${name || ''},\n\nChúc mừng bạn! Tài khoản BuildMate của bạn đã được xác thực và kích hoạt thành công.\n\nBạn đã có thể bắt đầu tạo yêu cầu sửa chữa, tìm kiếm đội thợ uy tín tại địa phương và đặt mua vật tư xây dựng với giá minh bạch và quy trình bảo vệ thanh toán an toàn.\n\nBắt đầu ngay: ${customerRequestsUrl}\n\nBuildMate — Hệ điều hành xây dựng`;

  const contentHtml = isEn
    ? `
      <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
        Hello ${displayName},
      </p>
      <p style="margin:0 0 16px;color:#1b2a4a;font-size:22px;line-height:1.3;font-weight:700;">
        Welcome to BuildMate!
      </p>
      <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
        Your account has been verified and activated successfully. You are now ready to experience a modern, transparent building and repair service:
      </p>
      <ul style="margin:0 0 20px 20px;padding:0;color:#4a4453;font-size:15px;line-height:1.8;">
        <li>Create repair requests with photo attachments and preferred schedules.</li>
        <li>Connect with verified, skilled local contractors.</li>
        <li>Browse and order construction materials with upfront quotes.</li>
        <li>Keep your payments protected in escrow until satisfactory completion.</li>
      </ul>
      ${emailButton(customerRequestsUrl, 'Start Exploring BuildMate →')}
      <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
        If you have any questions, our support team is always here to assist you.
      </p>
    `
    : `
      <p style="margin:0 0 12px;color:#1b2a4a;font-size:18px;">
        Xin chào ${displayName},
      </p>
      <p style="margin:0 0 16px;color:#1b2a4a;font-size:22px;line-height:1.3;font-weight:700;">
        Chào mừng bạn đến với BuildMate!
      </p>
      <p style="margin:0 0 16px;color:#4a4453;font-size:15px;line-height:1.6;">
        Tài khoản của bạn đã được xác thực và kích hoạt thành công. Từ bây giờ bạn có thể trải nghiệm các dịch vụ xây dựng và sửa chữa thuận tiện, minh bạch:
      </p>
      <ul style="margin:0 0 20px 20px;padding:0;color:#4a4453;font-size:15px;line-height:1.8;">
        <li>Tạo yêu cầu sửa chữa nhà ở với hình ảnh thực tế và khung giờ mong muốn.</li>
        <li>Kết nối với đội ngũ thợ lành nghề, được xác minh danh tính và năng lực.</li>
        <li>Tra cứu và đặt vật tư xây dựng trực tiếp từ các cửa hàng uy tín.</li>
        <li>An tâm thanh toán với cơ chế tạm giữ tiền cọc an toàn cho đến khi nghiệm thu.</li>
      </ul>
      ${emailButton(customerRequestsUrl, 'Bắt đầu sử dụng ngay →')}
      <p style="margin:20px 0 0;color:#6b6258;font-size:13px;line-height:1.5;">
        Nếu bạn cần trợ giúp, đội ngũ hỗ trợ BuildMate luôn sẵn sàng đồng hành cùng bạn.
      </p>
    `;

  return {
    subject,
    text,
    html: buildMateEmailLayout({
      language: isEn ? 'en' : 'vi',
      title: subject,
      preheader: isEn
        ? 'Your account has been verified and is ready to use.'
        : 'Tài khoản của bạn đã được xác thực và sẵn sàng sử dụng.',
      contentHtml,
    }),
  };
}

async function sendEmail({ to, subject, text, html }) {
  const mailer = getTransporter();

  if (!mailer) {
    console.log(
      `[email] SMTP chưa cấu hình. Bỏ qua gửi tới ${to}. Subject: ${subject}`
    );

    if (text) {
      console.log(text);
    }

    return {
      sent: false,
      skipped: true,
    };
  }

  try {
    const info = await mailer.sendMail({
      from: env.emailFrom || env.smtpFrom || `"BuildMate" <${env.emailUser || env.smtpUser}>`,
      to,
      subject,
      text,
      html,
    });

    console.log(`[email] Đã gửi thành công tới ${to} (Message-ID: ${info.messageId})`);

    return {
      sent: true,
      skipped: false,
      messageId: info.messageId,
      response: info.response,
      accepted: info.accepted,
    };
  } catch (err) {
    console.error(`[email] Lỗi gửi email tới ${to}:`, err.message);
    throw err;
  }
}

async function sendOtpMail({ to, name, otp, purpose, language = 'vi' }) {
  return sendEmail({
    to,
    ...buildOtpEmail({
      name,
      otp,
      purpose,
      language,
    }),
  });
}

async function sendPartnerApprovedEmail({ to, name, language }) {
  const message = renderPartnerApprovalEmail({
    name,
    language,
  });

  return sendEmail({
    to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}

async function sendWelcomeEmail({ to, name, role, language = 'vi' }) {
  const message = renderWelcomeEmail({
    name,
    role,
    language,
  });

  return sendEmail({
    to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}

async function sendVerificationEmail({ to, name, otp, language = 'vi' }) {
  return sendOtpMail({
    to,
    name,
    otp,
    purpose: 'verify',
    language,
  });
}

async function sendResetPasswordEmail({ to, name, otp, language = 'vi' }) {
  return sendOtpMail({
    to,
    name,
    otp,
    purpose: 'reset',
    language,
  });
}

const sendPasswordResetEmail = sendResetPasswordEmail;

module.exports = {
  sendEmail,
  buildMateEmailLayout,
  renderPartnerApprovalEmail,
  renderWelcomeEmail,
  otpEmailHtml,
  sendPartnerApprovedEmail,
  sendWelcomeEmail,
  sendVerificationEmail,
  sendResetPasswordEmail,
  sendPasswordResetEmail,
  buildOtpEmail,
  isSmtpConfigured,
  getTransporter,
  resetTransporter,
};