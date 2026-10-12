import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transport = null;
function getTransport() {
  if (!config.smtp.host) return null;
  transport ??= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
  return transport;
}

/** Returns { delivered } — false in local dev without SMTP, where the code is logged instead. */
export async function sendOtpEmail(email, code) {
  const t = getTransport();
  if (!t) {
    if (config.isProd) throw new Error('SMTP is not configured');
    if (!config.isTest) console.log(`[dev] OTP for ${email}: ${code}`);
    return { delivered: false };
  }
  await t.sendMail({
    from: config.smtp.from,
    to: email,
    subject: `${code} is your ${config.appName} code`,
    text: `Your ${config.appName} login code is ${code}. It expires in 10 minutes.\n\nIf you didn't ask for this, ignore this email.`,
  });
  return { delivered: true };
}
