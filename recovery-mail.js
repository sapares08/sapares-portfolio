import nodemailer from 'nodemailer';

export function recoveryMailConfig() {
  const user = process.env.GMAIL_USER || '';
  const recipient = process.env.RECOVERY_EMAIL || 'sapares08@gmail.com';
  const appPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  const oauth = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REFRESH_TOKEN];
  const email = value => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
  if (!email(user) || !email(recipient) || (!appPassword && !oauth.every(Boolean))) return null;
  return { user, recipient, auth: oauth.every(Boolean)
    ? { type: 'OAuth2', user, clientId: oauth[0], clientSecret: oauth[1], refreshToken: oauth[2] }
    : { user, pass: appPassword } };
}

export async function sendRecoveryEmail(code, transportOverride) {
  const config = recoveryMailConfig();
  if (!config) throw new Error('Email recovery is not configured.');
  const transport = transportOverride || nodemailer.createTransport({
    service: 'gmail', auth: config.auth, connectionTimeout: 15000, socketTimeout: 20000
  });
  try {
    await transport.sendMail({
      from: config.user, to: config.recipient,
      subject: 'Sapares portfolio password reset',
      text: 'Your Sapares portfolio reset code is ' + code +
        '. It expires in 10 minutes and can be used once. If you did not request this, ignore this email.'
    });
  } finally { transport.close?.(); }
}
