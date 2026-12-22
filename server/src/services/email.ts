import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../config/env.js';

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

const smtpTransporter =
  env.SMTP_USER && env.SMTP_PASS
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      })
    : null;

async function deliverEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (smtpTransporter) {
    try {
      await smtpTransporter.sendMail({
        from: `LeadNote <${env.SMTP_USER}>`,
        to,
        subject,
        html,
      });
      return true;
    } catch (err) {
      console.error('SMTP email error:', err);
    }
  }

  if (resend) {
    try {
      await resend.emails.send({
        from: env.EMAIL_FROM,
        to,
        subject,
        html,
      });
      return true;
    } catch (err) {
      console.error('Resend email error:', err);
    }
  }

  return false;
}

export async function sendOtpEmail(to: string, fullName: string, otp: string): Promise<{ sent: boolean; devOtp?: string }> {
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px;">
      <h2 style="color: #1d4ed8; margin: 0 0 12px;">LeadNote Verification Code</h2>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Hi ${fullName},</p>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Use the 6-digit verification code below to activate your LeadNote account. This code expires in <strong>5 minutes</strong>.</p>
      <div style="margin: 24px 0; padding: 16px; background: #eff6ff; border-radius: 12px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1d4ed8;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">If you did not request this code, you can safely ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="color: #9ca3af; font-size: 12px;">Every Connection Counts. Every Opportunity Matters.</p>
    </div>
  `;

  const sent = await deliverEmail(to, `${otp} is your LeadNote verification code`, html);
  if (sent) return { sent: true };

  console.log(`[DEV EMAIL OTP] To: ${to} | OTP: ${otp}`);
  return { sent: false, devOtp: env.NODE_ENV !== 'production' ? otp : undefined };
}

export async function sendPasswordResetOtpEmail(
  to: string,
  fullName: string,
  otp: string
): Promise<{ sent: boolean; devOtp?: string }> {
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px;">
      <h2 style="color: #1d4ed8; margin: 0 0 12px;">Reset Your LeadNote Password</h2>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Hi ${fullName},</p>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Use the 6-digit OTP below to reset your LeadNote password. This code expires in <strong>10 minutes</strong>.</p>
      <div style="margin: 24px 0; padding: 16px; background: #eff6ff; border-radius: 12px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1d4ed8;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">If you did not request a password reset, you can safely ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="color: #9ca3af; font-size: 12px;">Every Connection Counts. Every Opportunity Matters.</p>
    </div>
  `;

  const sent = await deliverEmail(to, `${otp} is your LeadNote password reset OTP`, html);
  if (sent) return { sent: true };

  console.log(`[DEV PASSWORD RESET OTP] To: ${to} | OTP: ${otp}`);
  return { sent: false, devOtp: env.NODE_ENV !== 'production' ? otp : undefined };
}

export async function sendGenericEmail(to: string, subject: string, html: string): Promise<boolean> {
  const sent = await deliverEmail(to, subject, html);
  if (sent) return true;
  console.log(`[DEV EMAIL] To: ${to} | Subject: ${subject}`);
  return true;
}
