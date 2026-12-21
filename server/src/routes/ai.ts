import { Router, Request, Response } from 'express';
import OpenAI from 'openai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const openai = env.OPENAI_API_KEY ? new OpenAI({ apiKey: env.OPENAI_API_KEY }) : null;

const assistSchema = z.object({
  task: z.enum([
    'summarize_notes',
    'categorize_contact',
    'identify_requirements',
    'suggest_followup',
    'generate_email',
    'recommend_next_actions',
    'lead_summary',
    'customer_summary',
  ]),
  context: z.string().min(1, 'Please provide notes or context for the AI assistant'),
  contactName: z.string().optional(),
  businessName: z.string().optional(),
});

function buildFallbackResponse(task: string, context: string, contactName?: string, businessName?: string): string {
  const name = contactName || 'the contact';
  const biz = businessName ? ` (${businessName})` : '';
  switch (task) {
    case 'summarize_notes':
      return `Meeting Summary for ${name}${biz}:\nâ€¢ Key Context: ${context.slice(0, 220)}${context.length > 220 ? '...' : ''}\nâ€¢ Action Item: Confirm scope and send a tailored follow-up within 24 hours.\nâ€¢ Recommended Next Step: Schedule a discovery call or prepare a draft quotation.`;
    case 'categorize_contact': {
      const lower = context.toLowerCase();
      const cat = lower.includes('ecommerce') || lower.includes('web') || lower.includes('software')
        ? 'Technology / Digital Services'
        : lower.includes('textile') || lower.includes('manufactur')
        ? 'Manufacturing & Retail'
        : 'Business Prospect';
      return `Suggested Category: ${cat}\nPriority: High-Potential Networking Lead\nRationale: Based on the discussion around "${context.slice(0, 120)}".`;
    }
    case 'identify_requirements':
      return `Identified Business Requirements for ${name}${biz}:\n1. Primary Need: ${context.slice(0, 160)}\n2. Deliverable Scope: Needs proposal breakdown with timeline & pricing.\n3. Opportunity: Convert to active Lead and attach a GST Quotation.`;
    case 'suggest_followup':
      return `Hi ${name}, it was great connecting with you${businessName ? ` from ${businessName}` : ''}! Following up on our conversation regarding "${context.slice(0, 90)}", would you be available for a quick 15-minute call this week to review next steps?`;
    case 'generate_email':
      return `Subject: Great connecting with you${businessName ? ` â€” ${businessName}` : ''} | Next Steps\n\nHi ${name},\n\nThank you for taking the time to speak with me. Based on our discussion (${context.slice(0, 140)}), I would love to share a tailored proposal outlining how we can help.\n\nPlease let me know a convenient time for a brief follow-up.\n\nBest regards,\nLead Note Network`;
    case 'recommend_next_actions':
      return `Recommended Next Actions:\n1. Log key requirements in the Lead Pipeline.\n2. Schedule a follow-up meeting with a 1-hour & 15-minute alarm reminder.\n3. Draft a formal Quotation with itemized pricing for ${name}.`;
    case 'lead_summary':
      return `Lead Opportunity Brief (${name}${biz}):\nâ€¢ Requirement: ${context.slice(0, 180)}\nâ€¢ Stage Recommendation: Move to "Requirement Collected" and issue a Quotation.`;
    case 'customer_summary':
      return `Customer Relationship Brief (${name}${biz}):\nâ€¢ History: ${context.slice(0, 180)}\nâ€¢ Retention Tip: Schedule a quarterly check-in and share new service offerings.`;
    default:
      return context;
  }
}

router.post('/assist', requireAuth, async (req: Request, res: Response) => {
  const parsed = assistSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid AI request' });
    return;
  }
  const { task, context, contactName, businessName } = parsed.data;

  if (openai) {
    try {
      const completion = await openai.chat.completions.create({
        model: env.OPENAI_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'You are Lead Note AI Networking Assistant. Provide concise, actionable, professional business networking & CRM assistance. Never invent facts not in the user context.',
          },
          {
            role: 'user',
            content: `Task: ${task}\nContact: ${contactName || 'N/A'}\nBusiness: ${businessName || 'N/A'}\nContext:\n${context}`,
          },
        ],
        temperature: 0.5,
        max_tokens: 500,
      });
      const output = completion.choices[0]?.message?.content || '';
      res.json({ output, provider: 'openai', requiresApproval: true });
      return;
    } catch (err) {
      console.error('OpenAI assist error, falling back:', err);
    }
  }

  const output = buildFallbackResponse(task, context, contactName, businessName);
  res.json({ output, provider: 'built-in', requiresApproval: true });
});

export default router;
