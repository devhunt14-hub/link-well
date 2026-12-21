import { Resend } from 'resend';
import { env } from '../config/env.js';

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export async function sendOtpEmail(to: string, fullName: string, otp: string): Promise<{ sent: boolean; devOtp?: string }> {
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px;">
      <h2 style="color: #5b21b6; margin: 0 0 12px;">Lead Note Verification Code</h2>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Hi ${fullName},</p>
      <p style="color: #374151; font-size: 15px; line-height: 1.5;">Use the 6-digit verification code below to activate your Lead Note account. This code expires in <strong>5 minutes</strong>.</p>
      <div style="margin: 24px 0; padding: 16px; background: #f5f3ff; border-radius: 12px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #5b21b6;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">If you did not request this code, you can safely ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="color: #9ca3af; font-size: 12px;">Every Connection Counts. Every Opportunity Matters.</p>
    </div>
  `;

  if (resend) {
    try {
      await resend.emails.send({
        from: env.EMAIL_FROM,
        to,
        subject: `${otp} is your Lead Note verification code`,
        html,
      });
      return { sent: true };
    } catch (err) {
      console.error('Resend OTP email error:', err);
    }
  }

  console.log(`[DEV EMAIL OTP] To: ${to} | OTP: ${otp}`);
  return { sent: false, devOtp: env.NODE_ENV !== 'production' ? otp : undefined };
}

export async function sendGenericEmail(to: string, subject: string, html: string): Promise<boolean> {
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
      return false;
    }
  }
  console.log(`[DEV EMAIL] To: ${to} | Subject: ${subject}`);
  return true;
}
