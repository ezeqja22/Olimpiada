// Sends one email through the site's Gmail account. Only our own server may call it:
// Railway blocks SMTP, so backend/email_service.py posts each message here instead.
// Vercel settings: GMAIL_USER, GMAIL_APP_PASSWORD, EMAIL_RELAY_SECRET (same value as on Railway).
import { createHash, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';

const MAX_SUBJECT = 300;
const MAX_HTML = 500_000;
const MIN_SECRET = 32;
const ONE_ADDRESS = /^[^\s@,;:<>"()[\]\\]+@[^\s@,;:<>"()[\]\\]+\.[^\s@,;:<>"()[\]\\]+$/;

const digest = value => createHash('sha256').update(value).digest();

function isAuthorized(header, secret) {
  return timingSafeEqual(digest(String(header || '')), digest(`Bearer ${secret}`));
}

function isValidMessage(message) {
  const { to, subject, html } = message || {};
  return typeof to === 'string' && to.length <= 254 && ONE_ADDRESS.test(to)
    && typeof subject === 'string' && subject.length > 0 && subject.length <= MAX_SUBJECT
    && typeof html === 'string' && html.length > 0 && html.length <= MAX_HTML;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const secret = (process.env.EMAIL_RELAY_SECRET || '').trim();
  const user = (process.env.GMAIL_USER || '').trim();
  // Google shows the app password in groups of four, so it is often pasted with spaces.
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  if (secret.length < MIN_SECRET || !user || !pass) return res.status(503).json({ error: 'not_configured' });
  if (!isAuthorized(req.headers.authorization, secret)) return res.status(401).json({ error: 'unauthorized' });

  let message;
  try {
    message = req.body; // Vercel parses JSON here and throws if it is malformed.
  } catch {
    message = null;
  }
  if (!isValidMessage(message)) return res.status(400).json({ error: 'invalid_message' });

  try {
    await nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    }).sendMail({
      from: { name: 'Olimpiada', address: user },
      to: message.to, subject: message.subject, html: message.html,
    });
    return res.status(200).json({ sent: true });
  } catch (error) {
    // Error text can repeat the recipient's address, so log only the codes.
    console.error('Gmail refused an email', error?.code, error?.responseCode);
    return res.status(502).json({ error: 'delivery_failed' });
  }
}
