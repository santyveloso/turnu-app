import "server-only";

const SUBJECT = "O teu link para entrar no Turnu";
const body = (link: string) =>
  `Olá!\n\nCarrega aqui para entrar no Turnu (o link vale 30 minutos e só funciona uma vez):\n${link}\n\nSe não foste tu, ignora este email.`;

/**
 * Sends the login link. Order: Resend (RESEND_API_KEY + MAIL_FROM), then SMTP (SMTP_USER + SMTP_PASS;
 * Gmail by default, SMTP_HOST/SMTP_PORT to change it; MAIL_FROM optional). Without either (local dev)
 * the link is logged and handed back so the page can show it. Nothing is sent by default.
 */
export async function sendLoginLink(email: string, link: string): Promise<{ sent: boolean; devLink?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (key && from) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: email,
        subject: SUBJECT,
        text: body(link),
      }),
    });
    if (!res.ok) throw new Error("Não consegui enviar o email. Tenta outra vez daqui a pouco.");
    return { sent: true };
  }
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (user && pass) {
    const { createTransport } = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    const transport = createTransport({ host: process.env.SMTP_HOST ?? "smtp.gmail.com", port, secure: port === 465, auth: { user, pass } });
    try {
      await transport.sendMail({ from: from ?? `Turnu <${user}>`, to: email, subject: SUBJECT, text: body(link) });
    } catch (e) {
      console.error("smtp", (e as Error).message);
      throw new Error("Não consegui enviar o email. Tenta outra vez daqui a pouco.");
    }
    return { sent: true };
  }
  if (process.env.NODE_ENV === "production" && process.env.TURNU_DEV_LOGIN !== "1")
    throw new Error("O envio de emails ainda não está configurado.");
  console.log(`[turnu] link de entrada para ${email}: ${link}`);
  return { sent: false, devLink: link };
}
