import { getMailerTransporter, getSmtpConfig } from '../config/mailer.js';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * @param {{ to: string; subject: string; heading: string; bodyLines?: string[]; ctaLabel?: string; ctaUrl?: string }} options
 */
export async function sendTransactionalEmail({
  to,
  subject,
  heading,
  bodyLines = [],
  ctaLabel = '',
  ctaUrl = '',
}) {
  const transporter = getMailerTransporter();
  const { host, port, mailFrom } = getSmtpConfig();
  const safeHeading = escapeHtml(heading || subject);
  const safeParagraphs = bodyLines
    .map((line) => `<p style="margin:0 0 12px;color:#525256;font-size:15px;line-height:1.6;">${escapeHtml(line)}</p>`)
    .join('');

  const ctaHtml =
    ctaLabel && ctaUrl
      ? `<div style="margin-top:24px;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#299D91;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">${escapeHtml(ctaLabel)}</a></div>`
      : '';

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;background:#F4F5F7;padding:32px 16px;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E8E8E8;border-radius:12px;overflow:hidden;">
        <div style="background:#191919;padding:20px 28px;">
          <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:-0.02em;">CAMPUS</span><span style="color:#299D91;font-size:18px;font-weight:700;">grid</span>
        </div>
        <div style="padding:28px;">
          <h2 style="margin:0 0 16px;color:#191919;font-size:20px;font-weight:700;">${safeHeading}</h2>
          ${safeParagraphs}
          ${ctaHtml}
        </div>
        <div style="padding:16px 28px;border-top:1px solid #E8E8E8;color:#878787;font-size:12px;">
          CampusGrid Operations &amp; Community Hub
        </div>
      </div>
    </div>
  `;

  if (!transporter) {
    console.log(`[Mailer Preview] SMTP not configured (host=${host || 'missing'}). Skipping send to ${to} (${subject}).`);
    return { delivered: false, reason: 'smtp_not_configured' };
  }

  const mailOptions = {
    from: mailFrom,
    to,
    subject,
    text: `${heading}\n\n${bodyLines.join('\n')}${ctaUrl ? `\n\n${ctaUrl}` : ''}`,
    html,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    return { delivered: true, messageId: info.messageId };
  } catch (err) {
    console.warn(`Email delivery via ${host}:${port} did not succeed:`, err?.code || 'SMTP_ERROR');
    if (port !== 465 && (err?.code === 'ETIMEDOUT' || err?.code === 'ECONNREFUSED' || err?.code === 'ESOCKET')) {
      try {
        const fallbackTransporter = getMailerTransporter(465);
        if (fallbackTransporter) {
          const info = await fallbackTransporter.sendMail(mailOptions);
          return { delivered: true, messageId: info.messageId };
        }
      } catch (fallbackErr) {
        console.warn('Email fallback via port 465 did not succeed:', fallbackErr?.code || 'SMTP_ERROR');
      }
    }
    return { delivered: false, reason: err?.code || 'smtp_send_failed' };
  }
}
