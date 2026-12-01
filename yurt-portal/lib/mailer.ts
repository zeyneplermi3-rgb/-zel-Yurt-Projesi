import nodemailer from "nodemailer";

export interface MailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export function getMailerProvider(): "smtp" | "resend" | null {
  const smtpUser = (process.env.SMTP_USER || "").trim();
  const smtpPass = (process.env.SMTP_PASS || "").trim();
  if (smtpUser && smtpPass) {
    return "smtp";
  }
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    return "resend";
  }
  return null;
}

export function isMailerConfigured(): boolean {
  return getMailerProvider() !== null;
}

export async function sendEmail(payload: MailPayload): Promise<void> {
  const provider = getMailerProvider();

  if (provider === "smtp") {
    const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
    const port = Number(process.env.SMTP_PORT || "465");
    const secure = process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === "true"
      : port === 465;
    const user = (process.env.SMTP_USER || "").trim();
    const pass = (process.env.SMTP_PASS || "").trim();
    const from = (process.env.SMTP_FROM || `Yurtify <${user}>`).trim();

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return;
  }

  if (provider === "resend") {
    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    const from = (process.env.RESEND_FROM || "Yurtify <onboarding@resend.dev>").trim();

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Resend API hatası (${res.status}): ${errBody}`);
    }
    return;
  }

  throw new Error("E-posta gönderim servisi yapılandırılmamış.");
}
