import { Resend } from "resend";
import { logger } from "./logger";

let client: Resend | null | undefined;

function getClient(): Resend | null {
  if (client !== undefined) return client;
  const apiKey = process.env.RESEND_API_KEY;
  client = apiKey ? new Resend(apiKey) : null;
  return client;
}

/** "failed" means Resend refused or couldn't be reached; "not_configured" means email is turned off. */
export type EmailResult = "sent" | "failed" | "not_configured";

async function sendEmail(options: { from: string; to: string; subject: string; html: string }): Promise<EmailResult> {
  const resend = getClient();
  if (!resend) {
    logger.warn({ to: options.to, subject: options.subject }, "RESEND_API_KEY not set; skipping email send");
    return "not_configured";
  }
  try {
    const result = await resend.emails.send(options);
    if (result.error) {
      logger.error({ err: result.error, to: options.to, subject: options.subject }, "Failed to send email");
      return "failed";
    }
    logger.info({ id: result.data?.id, to: options.to, subject: options.subject }, "Email sent");
    return "sent";
  } catch (error) {
    logger.error({ err: error, to: options.to, subject: options.subject }, "Failed to send email");
    return "failed";
  }
}

const APP_URL = "https://iqra.live";
// Colours from brand/colors/tokens.json.
const BRAND_TERRACOTTA = "#A9472A";
const BRAND_SAND = "#F5EDE2";
const BRAND_CARD = "#FFFAF4";
const BRAND_INK = "#33241C";
const BRAND_INK_MUTED = "#6B584B";
const BRAND_LINE = "#E2D2C0";

function emailLayout(options: { preheader: string; bodyHtml: string }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:${BRAND_SAND};font-family:Georgia,'Times New Roman',serif;">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(options.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${BRAND_SAND};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:${BRAND_CARD};border-radius:14px;overflow:hidden;border:1px solid ${BRAND_LINE};">
          <tr>
            <td style="background-color:${BRAND_CARD};border-top:4px solid ${BRAND_TERRACOTTA};border-bottom:1px solid ${BRAND_LINE};padding:28px 40px;text-align:center;">
              <img src="${APP_URL}/pwa-192.png" width="48" height="48" alt="IQRA" style="display:inline-block;border-radius:10px;" />
              <div style="color:${BRAND_INK};font-size:22px;font-weight:bold;letter-spacing:1px;margin-top:12px;">IQRA</div>
              <div style="color:${BRAND_INK_MUTED};font-size:13px;margin-top:4px;font-style:italic;">Classical wisdom for principled decisions</div>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 40px;color:${BRAND_INK};font-size:16px;line-height:1.7;">
              ${options.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;background-color:${BRAND_SAND};border-top:1px solid ${BRAND_LINE};text-align:center;">
              <div style="color:${BRAND_INK_MUTED};font-size:12px;line-height:1.6;">
                IQRA &middot; <a href="${APP_URL}" style="color:${BRAND_TERRACOTTA};text-decoration:none;">iqra.live</a><br />
                This is an automated message; replies to this address are not monitored.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function ctaButton(label: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px auto 8px;"><tr>
    <td style="background-color:${BRAND_TERRACOTTA};border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;font-family:Arial,Helvetica,sans-serif;">${escapeHtml(label)}</a>
    </td>
  </tr></table>`;
}

export function renderWelcomeEmailHtml(name: string) {
  return emailLayout({
      preheader: "Your account is ready — start a conversation grounded in traditional Islamic guidance.",
      bodyHtml: `
        <p style="margin:0 0 16px;">Assalamu alaikum ${escapeHtml(name)},</p>
        <p style="margin:0 0 16px;">Welcome to IQRA. Your account has been created, and your personal chat is ready whenever you are.</p>
        <p style="margin:0 0 16px;">Ask about ethics, leadership, and daily conduct — every answer is grounded in traditional Islamic texts and scholarship.</p>
        <div style="text-align:center;">${ctaButton("Start a Conversation", APP_URL)}</div>
        <p style="margin:24px 0 0;color:${BRAND_INK_MUTED};font-size:14px;">May your journey of reflection be a source of benefit.</p>
      `.trim(),
  });
}

export async function sendWelcomeEmail(to: string, name: string) {
  const from = process.env.RESEND_FROM_WELCOME_EMAIL;
  if (!from) {
    logger.warn({ to }, "RESEND_FROM_WELCOME_EMAIL not set; skipping welcome email");
    return;
  }
  await sendEmail({
    from,
    to,
    subject: "Welcome to IQRA",
    html: renderWelcomeEmailHtml(name),
  });
}

export function renderDonationThankYouEmailHtml(amountCents: number) {
  const amount = (amountCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return emailLayout({
      preheader: `Jazakumullahu khairan — your gift of ${amount} was received.`,
      bodyHtml: `
        <p style="margin:0 0 16px;">Assalamu alaikum,</p>
        <p style="margin:0 0 16px;">Jazakumullahu khairan for your generous donation.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;">
          <tr>
            <td style="background-color:${BRAND_SAND};border:1px solid ${BRAND_LINE};border-radius:8px;padding:20px;text-align:center;">
              <div style="color:${BRAND_INK_MUTED};font-size:13px;text-transform:uppercase;letter-spacing:1px;font-family:Arial,Helvetica,sans-serif;">Donation received</div>
              <div style="color:${BRAND_TERRACOTTA};font-size:30px;font-weight:bold;margin-top:6px;">${escapeHtml(amount)}</div>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 16px;">Your support keeps IQRA available and growing — helping more people find guidance rooted in traditional knowledge.</p>
        <p style="margin:24px 0 0;color:${BRAND_INK_MUTED};font-size:14px;">"The believer's shade on the Day of Resurrection will be their charity." — Tirmidhi</p>
      `.trim(),
  });
}

export async function sendDonationThankYouEmail(to: string, amountCents: number) {
  const from = process.env.RESEND_FROM_DONATION_EMAIL;
  if (!from) {
    logger.warn({ to }, "RESEND_FROM_DONATION_EMAIL not set; skipping donation thank-you email");
    return;
  }
  await sendEmail({
    from,
    to,
    subject: "Thank you for supporting IQRA",
    html: renderDonationThankYouEmailHtml(amountCents),
  });
}

export function renderPasswordResetEmailHtml(name: string, resetUrl: string) {
  return emailLayout({
      preheader: "Reset your IQRA password — this link expires in 1 hour.",
      bodyHtml: `
        <p style="margin:0 0 16px;">Assalamu alaikum ${escapeHtml(name)},</p>
        <p style="margin:0 0 16px;">We received a request to reset the password for your IQRA account. Choose a new password using the button below. For your security, this link expires in one hour.</p>
        <div style="text-align:center;">${ctaButton("Reset Password", resetUrl)}</div>
        <p style="margin:24px 0 0;color:${BRAND_INK_MUTED};font-size:14px;">If you didn't request this, you can safely ignore this email — your password will not be changed.</p>
      `.trim(),
  });
}

export async function sendPasswordResetEmail(to: string, name: string, token: string) {
  const from = process.env.RESEND_FROM_PASSWORD_RESET || process.env.RESEND_FROM_WELCOME_EMAIL;
  if (!from) {
    logger.warn(
      { to },
      "No password-reset from address (RESEND_FROM_PASSWORD_RESET / RESEND_FROM_WELCOME_EMAIL) set; skipping password reset email",
    );
    return;
  }
  const resetUrl = `${APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendEmail({
    from,
    to,
    subject: "Reset your IQRA password",
    html: renderPasswordResetEmailHtml(name, resetUrl),
  });
}

/** A pack's receipt for the buyer. `giftFor` names the recipient when the pack was a gift. */
export function renderPackReceiptEmailHtml(receipt: {
  packName: string;
  amountCents: number;
  paidAt: Date;
  giftFor?: string | null;
}) {
  const amount = (receipt.amountCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const date = receipt.paidAt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const forWhom = receipt.giftFor ? `Gift for ${receipt.giftFor}` : "For you";
  const row = (label: string, value: string) => `<tr>
            <td style="padding:6px 0;color:${BRAND_INK_MUTED};font-size:14px;">${escapeHtml(label)}</td>
            <td style="padding:6px 0;text-align:right;font-size:14px;">${escapeHtml(value)}</td>
          </tr>`;
  return emailLayout({
    preheader: `Your receipt for ${receipt.packName} (${amount}).`,
    bodyHtml: `
        <p style="margin:0 0 16px;">Assalamu alaikum,</p>
        <p style="margin:0 0 16px;">Thank you for your purchase. Here is your receipt.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background-color:${BRAND_SAND};border:1px solid ${BRAND_LINE};border-radius:8px;padding:12px 20px;">
          ${row("Pack", receipt.packName)}
          ${row("For", forWhom)}
          ${row("Date", date)}
          ${row("Amount paid", amount)}
        </table>
        ${
          receipt.giftFor
            ? `<p style="margin:0 0 16px;">We've emailed ${escapeHtml(receipt.giftFor)} to let them know about your gift.</p>`
            : `<p style="margin:0 0 16px;">The pack is already on your account.</p>`
        }
        <div style="text-align:center;">${ctaButton("Open IQRA", APP_URL)}</div>
      `.trim(),
  });
}

export async function sendPackReceiptEmail(
  to: string,
  receipt: Parameters<typeof renderPackReceiptEmailHtml>[0],
) {
  const from = process.env.RESEND_FROM_DONATION_EMAIL;
  if (!from) {
    logger.warn({ to }, "RESEND_FROM_DONATION_EMAIL not set; skipping pack receipt email");
    return;
  }
  await sendEmail({
    from,
    to,
    subject: receipt.giftFor ? "Your IQRA gift receipt" : "Your IQRA receipt",
    html: renderPackReceiptEmailHtml(receipt),
  });
}

/**
 * Tells a recipient about a gifted pack. `claimUrl` carries the one-time code when
 * they have no account yet; otherwise the pack is already on their account.
 */
export function renderGiftEmailHtml(gift: {
  fromName: string;
  recipientName?: string | null;
  packTitle: string;
  claimUrl: string | null;
}) {
  const greeting = gift.recipientName ? `Assalamu alaikum ${escapeHtml(gift.recipientName)},` : "Assalamu alaikum,";
  return emailLayout({
    preheader: `${gift.fromName} has given you ${gift.packTitle} on IQRA.`,
    bodyHtml: `
        <p style="margin:0 0 16px;">${greeting}</p>
        <p style="margin:0 0 16px;"><b>${escapeHtml(gift.fromName)}</b> has given you a gift on IQRA: <b>${escapeHtml(gift.packTitle)}</b>.</p>
        <p style="margin:0 0 16px;">IQRA answers questions on ethics, leadership and daily conduct, grounded in traditional Islamic texts and scholarship.</p>
        ${
          gift.claimUrl
            ? `<p style="margin:0 0 16px;">Use the button below to create your free account, or sign in if you already have one. The gift is added to your account straight away.</p>
        <div style="text-align:center;">${ctaButton("Get your gift", gift.claimUrl)}</div>
        <p style="margin:24px 0 0;color:${BRAND_INK_MUTED};font-size:14px;">This link works once and is meant only for you, so please don't share it.</p>`
            : `<p style="margin:0 0 16px;">It is already on your account. Sign in to use it.</p>
        <div style="text-align:center;">${ctaButton("Sign in to IQRA", `${APP_URL}/login`)}</div>`
        }
      `.trim(),
  });
}

export async function sendGiftEmail(to: string, gift: Parameters<typeof renderGiftEmailHtml>[0]): Promise<EmailResult> {
  const from = process.env.RESEND_FROM_DONATION_EMAIL;
  if (!from) {
    logger.error({ to }, "RESEND_FROM_DONATION_EMAIL not set; skipping gift email");
    return "not_configured";
  }
  return sendEmail({
    from,
    to,
    subject: `${gift.fromName} sent you a gift on IQRA`,
    html: renderGiftEmailHtml(gift),
  });
}

export function giftClaimUrl(token: string): string {
  return `${APP_URL}/gift?token=${encodeURIComponent(token)}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/gu, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/** Tells the team that someone reported an answer (lib/answer-reports.ts). */
export async function sendAnswerReportEmail(report: {
  reason: string;
  note: string | null;
  question: string | null;
  answer: string;
  signedIn: boolean;
}): Promise<void> {
  const from = process.env.RESEND_FROM_WELCOME_EMAIL;
  const to = process.env.ANSWER_REPORTS_EMAIL || "contact@iqra.live";
  if (!from) {
    logger.warn("RESEND_FROM_WELCOME_EMAIL not set; skipping answer report email");
    return;
  }
  const clip = (text: string) => escapeHtml(text.length > 3000 ? `${text.slice(0, 3000)}…` : text).replace(/\n/gu, "<br>");
  await sendEmail({
    from,
    to,
    subject: `IQRA answer reported: ${report.reason}`,
    html: emailLayout({
      preheader: `An answer was reported as ${report.reason}.`,
      bodyHtml: `
        <p style="margin:0 0 16px;">An answer was reported as <b>${escapeHtml(report.reason)}</b> by ${report.signedIn ? "a signed-in user" : "a visitor"}.</p>
        ${report.note ? `<p style="margin:0 0 16px;"><b>Their note:</b><br>${clip(report.note)}</p>` : ""}
        ${report.question ? `<p style="margin:0 0 16px;"><b>Question:</b><br>${clip(report.question)}</p>` : ""}
        <p style="margin:0 0 16px;"><b>Answer:</b><br>${clip(report.answer)}</p>
        <p style="margin:0;color:${BRAND_INK_MUTED};font-size:14px;">Every report is kept in the answer_reports table.</p>
      `.trim(),
    }),
  });
}
