const nodemailer = require('nodemailer');
const axios = require('axios');

/**
 * Send email utility supporting:
 * 1. SMTP (e.g. Gmail App Password, Mailtrap, SendGrid SMTP) via SMTP_HOST + SMTP_USER + SMTP_PASS
 * 2. Resend HTTP API via RESEND_API_KEY
 * 3. Development console simulation when neither provider is configured
 */
const sendEmail = async ({ to, subject, text, html }) => {
  const fromAddress =
    process.env.SMTP_FROM ||
    process.env.RESEND_FROM ||
    '"CodeCollab Support" <noreply@codecollab.com>';

  // 1. Resend HTTP API
  if (process.env.RESEND_API_KEY) {
    try {
      const response = await axios.post(
        'https://api.resend.com/emails',
        {
          from: fromAddress,
          to: Array.isArray(to) ? to : [to],
          subject,
          text,
          html,
        },
        {
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        }
      );

      const messageId = response.data?.id || '';
      console.log(`[Email Sent via Resend] ID: ${messageId} to ${to}`);
      return { success: true, provider: 'resend', messageId };
    } catch (error) {
      const apiMsg =
        error.response?.data?.message ||
        error.response?.data?.error ||
        error.message ||
        'Resend API request failed';
      console.error('Error sending email via Resend:', apiMsg);
      const wrapped = new Error(apiMsg);
      wrapped.provider = 'resend';
      throw wrapped;
    }
  }

  // 2. SMTP (Nodemailer)
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const port = parseInt(process.env.SMTP_PORT || '587', 10);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      const info = await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        text,
        html,
      });

      console.log(`[Email Sent via SMTP] Message ID: ${info.messageId} to ${to}`);
      return { success: true, provider: 'smtp', messageId: info.messageId };
    } catch (error) {
      console.error('Error sending email via SMTP:', error.message);
      const wrapped = new Error(error.message || 'SMTP delivery failed');
      wrapped.provider = 'smtp';
      throw wrapped;
    }
  }

  // 3. No provider configured: log for local development only
  console.log('----------------------------------------------------');
  console.log(`[DEV EMAIL SIMULATION - NOT DELIVERED] To: ${to}`);
  console.log(`Subject: ${subject}`);
  console.log(`Content:\n${text || html}`);
  console.log('----------------------------------------------------');
  return {
    success: false,
    simulated: true,
    notConfigured: true,
    message: 'Email provider is not configured (set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in backend/.env).',
  };
};

module.exports = sendEmail;
