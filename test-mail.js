require('dotenv').config();
const nodemailer = require('nodemailer');

const t = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: process.env.SMTP_SECURE === 'true',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

t.sendMail({
  from: process.env.SMTP_FROM,
  to: 'ceofouziaarshad@gmail.com',   // yahan doosri email likho
  subject: 'EduPilot SMTP test',
  text: 'Test OTP: 123456'
}).then(r => {
  console.log('accepted:', r.accepted);
  console.log('rejected:', r.rejected);
  console.log('response:', r.response);
}).catch(e => console.error('ERROR:', e.message));