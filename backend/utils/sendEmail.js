const nodemailer = require('nodemailer');

/**
 * Send email utility using Nodemailer.
 * If SMTP credentials exist in process.env, it sends via SMTP.
 * Otherwise, it logs the reset link to the console for seamless local development.
 */
const sendEmail = async ({ to, subject, text, html }) => {
  try {
    if (process.env.SMTP_HOST && process.env.SMTP_USER) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      const info = await transporter.sendMail({
        from: process.env.SMTP_FROM || '"CodeCollab Support" <noreply@codecollab.com>',
        to,
        subject,
        text,
        html,
      });

      console.log(`[Email Sent] Message ID: ${info.messageId} to ${to}`);
      return { success: true, messageId: info.messageId };
    } else {
      // In development without SMTP credentials, log the email content so testing works
      console.log('----------------------------------------------------');
      console.log(`[DEV EMAIL SIMULATION] To: ${to}`);
      console.log(`Subject: ${subject}`);
      console.log(`Content:\n${text || html}`);
      console.log('----------------------------------------------------');
      return { success: true, simulated: true };
    }
  } catch (error) {
    console.error('Error sending email:', error.message);
    throw error;
  }
};

module.exports = sendEmail;
