import nodemailer from 'nodemailer';

function cleanEnv(val) {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function getSmtpConfig() {
  const user = cleanEnv(process.env.SMTP_USER);
  let pass = cleanEnv(process.env.SMTP_PASS);
  let host = cleanEnv(process.env.SMTP_HOST);
  if (!host && user.toLowerCase().endsWith('@gmail.com')) {
    host = 'smtp.gmail.com';
  }
  if (host.toLowerCase().includes('gmail.com') && pass) {
    pass = pass.replace(/\s+/g, '');
  }
  const port = Number(cleanEnv(process.env.SMTP_PORT)) || 587;
  const mailFrom = cleanEnv(process.env.MAIL_FROM) || (user ? `CampusGrid <${user}>` : 'CampusGrid <no-reply@campusgrid.org>');
  return { host, port, user, pass, mailFrom };
}

export function getMailerTransporter(overridePort) {
  const { host, port: configuredPort, user, pass } = getSmtpConfig();
  if (!host || !user || !pass) {
    return null;
  }

  const port = overridePort || configuredPort;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    auth: {
      user,
      pass,
    },
  });
}
