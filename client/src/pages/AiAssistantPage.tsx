import { FormEvent, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { api } from '../lib/api';

const TASKS = [
  { key: 'summarize_notes', label: 'Summarize Meeting Notes' },
  { key: 'categorize_contact', label: 'Categorize Contact' },
  { key: 'identify_requirements', label: 'Identify Business Requirements' },
  { key: 'suggest_followup', label: 'Suggest Follow-up Message' },
  { key: 'generate_email', label: 'Generate Professional Email' },
  { key: 'recommend_next_actions', label: 'Recommend Next Actions' },
  { key: 'lead_summary', label: 'Generate Lead Summary' },
  { key: 'customer_summary', label: 'Summarize Customer History' },
];

export function AiAssistantPage() {
  const [task, setTask] = useState('summarize_notes');
  const [contactName, setContactName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [context, setContext] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api<{ output: string }>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ task, contactName, businessName, context }),
      });
      setOutput(res.output);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI Networking Assistant</h1>
        <p className="text-sm text-slate-500">Draft follow-ups, summarize meeting notes & extract business requirements (approval required before sending)</p>
      </div>

      <form onSubmit={handleRun} className="card p-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Assistant Task</label>
            <select value={task} onChange={(e) => setTask(e.target.value)} className="input-field">
              {TASKS.map((t) => (
                <option key={t.key} value={t.key}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Contact Name (Optional)</label>
            <input value={contactName} onChange={(e) => setContactName(e.target.value)} className="input-field" placeholder="Rajesh Kumar" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Business Name (Optional)</label>
            <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="input-field" placeholder="Rajesh Textiles" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Meeting Notes / Context *</label>
          <textarea
            required
            rows={4}
            value={context}
            onChange={(e) => setContext(e.target.value)}
            className="input-field"
            placeholder="Paste meeting notes, conversation details, or customer requirements..."
          />
        </div>

        <button type="submit" disabled={loading} className="btn-primary px-6 py-3 text-sm inline-flex items-center gap-2 cursor-pointer">
          <Sparkles className="h-4 w-4" /> {loading ? 'Analyzing...' : 'Generate AI Suggestion'}
        </button>
      </form>

      {output && (
        <div className="card p-6 space-y-3 border-2 border-purple-200 bg-purple-50/40">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-purple-800">AI Suggestion (Review Before Use)</span>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(output)}
              className="px-3 py-1 rounded-lg bg-white border border-purple-200 text-xs font-semibold text-purple-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 leading-relaxed">{output}</pre>
        </div>
      )}
    </div>
  );
}
