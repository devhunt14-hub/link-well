import { Link } from 'react-router-dom';
import {
  BellRing,
  QrCode,
  Users,
  TrendingUp,
  FileText,
  Receipt,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Smartphone,
} from 'lucide-react';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-lg">
              L
            </div>
            <span className="font-bold text-xl tracking-tight">LinkWell</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link to="/features" className="hover:text-blue-700">Features</Link>
            <Link to="/pricing" className="hover:text-blue-700">Pricing</Link>
            <Link to="/about" className="hover:text-blue-700">About</Link>
            <Link to="/contact" className="hover:text-blue-700">Contact</Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link to="/login" className="px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap">
              Sign In
            </Link>
            <Link to="/register" className="btn-primary px-3.5 sm:px-4 py-2 text-xs sm:text-sm whitespace-nowrap">
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-20 text-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold mb-6">
          <Sparkles className="h-3.5 w-3.5" /> Smart Networking, CRM, Meeting Alarms & Billing
        </div>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 max-w-4xl mx-auto leading-tight">
          Every Connection Counts. <br className="hidden sm:block" />
          <span className="text-blue-700">Every Opportunity Matters.</span>
        </h1>
        <p className="mt-5 text-lg text-slate-600 max-w-2xl mx-auto">
          Never lose a contact, forget a meeting, or miss a deal. Connect via QR codes, get clock-style ringing meeting alarms, manage leads, and send GST quotations & invoices from one mobile-first platform.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link to="/register" className="btn-primary border border-blue-700 px-7 py-3.5 text-base inline-flex items-center gap-2 w-full sm:w-auto justify-center whitespace-nowrap">
            Start Networking Free <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
          <Link
            to="/login"
            className="px-7 py-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-base text-slate-800 w-full sm:w-auto text-center whitespace-nowrap"
          >
            Sign In to Workspace
          </Link>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
          <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-blue-700" /> Never Lose a Contact</span>
          <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-blue-700" /> Never Forget a Meeting</span>
          <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-blue-700" /> Never Miss an Opportunity</span>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { icon: QrCode, title: 'Smart QR Connect', desc: 'Share your privacy-controlled digital business card, scan participant QRs, and track event connections.' },
            { icon: BellRing, title: 'Clock-Style Meeting Alarms', desc: 'Multi-interval reminders with ringing popup alerts, audio chime, and 5–30 min snooze synced across devices.' },
            { icon: Users, title: 'Smart Contacts & OCR', desc: 'Duplicate detection, CSV/Excel import-export, event tagging, and visiting card OCR scanning.' },
            { icon: TrendingUp, title: 'Lead Pipeline & CRM', desc: 'Kanban sales pipeline, automatic customer conversion on win, follow-ups, tasks, and full 360 history.' },
            { icon: FileText, title: 'GST Quotations & Revisions', desc: 'Itemized CGST/SGST or IGST quotes, version history (V1, V2), PDF export, and online customer acceptance.' },
            { icon: Receipt, title: 'Invoices & Payment Tracking', desc: 'One-click conversion from accepted quotes to invoices, partial payments, and live balance tracking.' },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="card p-6">
                <div className="h-11 w-11 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center mb-4">
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="font-bold text-lg text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Mobile First Banner */}
      <section className="bg-gradient-to-tr from-red-600 to-blue-700 text-white py-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 text-blue-200 text-xs font-semibold uppercase mb-2">
              <Smartphone className="h-4 w-4" /> Mobile-First PWA
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold">Built for Conferences, Field Sales & Founders</h2>
            <p className="mt-2 text-blue-100 text-sm max-w-xl">
              Install LinkWell on your phone, scan QR codes or visiting cards in seconds, and receive real-time updates without refreshing.
            </p>
          </div>
          <Link to="/register" className="px-6 py-3.5 rounded-xl bg-white text-blue-800 font-bold text-sm shrink-0 hover:bg-blue-50 w-full md:w-auto text-center">
            Create Free Account
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <p>© {new Date().getFullYear()} LinkWell. Every Connection Counts.</p>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-5 gap-y-2">
            <Link to="/about" className="hover:text-blue-700">About</Link>
            <Link to="/features" className="hover:text-blue-700">Features</Link>
            <Link to="/pricing" className="hover:text-blue-700">Pricing</Link>
            <Link to="/privacy" className="hover:text-blue-700">Privacy</Link>
            <Link to="/terms" className="hover:text-blue-700">Terms</Link>
            <Link to="/contact" className="hover:text-blue-700">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
