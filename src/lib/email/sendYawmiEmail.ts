import nodemailer from "nodemailer";

export interface SendYawmiEmailInput {
  to: string;
  subject: string;
  title: string;
  bodyHtml: string;
  ctaText?: string;
  ctaUrl?: string;
  otpCode?: string;
}

export class SmtpNotConfiguredError extends Error {
  status = 503;
  constructor() {
    super(
      "لم يتم تهيئة إعدادات البريد الإلكتروني (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM) في متغيرات البيئة على Vercel."
    );
    this.name = "SmtpNotConfiguredError";
  }
}

function buildYawmiEmailHtml({
  title,
  bodyHtml,
  ctaText,
  ctaUrl,
  otpCode,
}: Omit<SendYawmiEmailInput, "to" | "subject">): string {
  const otpBlock = otpCode
    ? `<div style="margin:24px 0;text-align:center;">
        <div style="display:inline-block;padding:16px 32px;background-color:#eef2ff;border:2px dashed #4f46e5;border-radius:16px;font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#312e81;direction:ltr;">
          ${otpCode}
        </div>
      </div>`
    : "";

  const ctaBlock =
    ctaText && ctaUrl
      ? `<div style="text-align:center;margin:28px 0;">
          <a href="${ctaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 32px;border-radius:12px;">
            ${ctaText}
          </a>
        </div>
        <div style="margin-top:18px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;word-break:break-all;">
          إذا واجهت مشكلة في الزر، انسخ الرابط التالي والصقه في متصفحك:<br />
          <a href="${ctaUrl}" style="color:#4f46e5;">${ctaUrl}</a>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - يَومي | Yawmi</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 30px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5 0%,#059669 100%);padding:28px 32px;text-align:center;">
              <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:0.5px;">يَومي &nbsp;|&nbsp; Yawmi</div>
              <div style="font-size:13px;color:rgba(255,255,255,0.88);margin-top:6px;">نظام إدارة الحضور والانصراف الذكي</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 14px 0;font-size:20px;font-weight:800;color:#0f172a;">${title}</h1>
              <div style="font-size:14px;line-height:1.8;color:#334155;">
                ${bodyHtml}
              </div>
              ${otpBlock}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:18px 32px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
              &copy; ${new Date().getFullYear()} يَومي (Yawmi). جميع الحقوق محفوظة.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Unified server-side email sender for all Yawmi outgoing emails using Brevo/SMTP via nodemailer.
 */
export async function sendYawmiEmail(input: SendYawmiEmailInput): Promise<void> {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpFrom = process.env.SMTP_FROM || smtpUser;

  if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
    throw new SmtpNotConfiguredError();
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: smtpFrom,
    to: input.to.trim().toLowerCase(),
    subject: input.subject,
    html: buildYawmiEmailHtml(input),
  });
}
