import { getDb } from './client.js';

const SCHEMA_STATEMENTS = [
  `PRAGMA foreign_keys = ON;`,

  // 1. Users
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    username TEXT UNIQUE,
    user_code TEXT UNIQUE,
    mobile TEXT,
    password_hash TEXT,
    google_id TEXT UNIQUE,
    role TEXT NOT NULL DEFAULT 'user', -- 'user' | 'admin'
    is_verified INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_suspended INTEGER NOT NULL DEFAULT 0,
    suspended_reason TEXT,
    suspended_at TEXT,
    suspended_until TEXT,
    deleted_at TEXT,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    is_online INTEGER NOT NULL DEFAULT 0,
    last_seen_at TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`,

  // Email OTPs
  `CREATE TABLE IF NOT EXISTS email_otps (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    is_used INTEGER NOT NULL DEFAULT 0,
    is_invalidated INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 2. User Profiles
  `CREATE TABLE IF NOT EXISTS user_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    designation TEXT,
    bio TEXT,
    avatar_url TEXT,
    city TEXT,
    state TEXT,
    country TEXT DEFAULT 'India',
    timezone TEXT DEFAULT 'Asia/Kolkata',
    notification_email INTEGER NOT NULL DEFAULT 1,
    notification_push INTEGER NOT NULL DEFAULT 1,
    notification_browser INTEGER NOT NULL DEFAULT 1,
    followup_reminders INTEGER NOT NULL DEFAULT 1,
    alarm_sound TEXT DEFAULT 'chime',
    default_snooze_minutes INTEGER NOT NULL DEFAULT 10,
    max_snooze_count INTEGER NOT NULL DEFAULT 5,
    unlimited_snooze INTEGER NOT NULL DEFAULT 0,
    default_reminder_intervals TEXT DEFAULT '["60","15"]',
    quiet_hours_start TEXT,
    quiet_hours_end TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 3. Business Profiles
  `CREATE TABLE IF NOT EXISTS business_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    business_name TEXT,
    business_category TEXT,
    website TEXT,
    services_offered TEXT,
    logo_url TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    gstin TEXT,
    currency TEXT NOT NULL DEFAULT 'INR',
    default_payment_terms TEXT DEFAULT 'Net 15 Days',
    default_quotation_validity_days INTEGER NOT NULL DEFAULT 15,
    quotation_prefix TEXT DEFAULT 'QT',
    invoice_prefix TEXT DEFAULT 'INV',
    default_tax_rate REAL NOT NULL DEFAULT 18,
    terms_and_conditions TEXT DEFAULT '1. Payment due within agreed terms.\n2. Goods/Services once delivered will not be taken back.',
    authorized_signature_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 4. Networking Events
  `CREATE TABLE IF NOT EXISTS networking_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    event_type TEXT DEFAULT 'Conference',
    event_date TEXT NOT NULL,
    event_time TEXT,
    location TEXT,
    organizer TEXT,
    description TEXT,
    notes TEXT,
    reminder_sent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 5. Contacts
  `CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    designation TEXT,
    profile_picture TEXT,
    business_name TEXT,
    business_category TEXT,
    business_website TEXT,
    services_required TEXT,
    business_requirements TEXT,
    where_we_met TEXT,
    event_id TEXT,
    event_name TEXT,
    meeting_location TEXT,
    meeting_date TEXT,
    meeting_notes TEXT,
    followup_date TEXT,
    followup_time TEXT,
    reminder_preferences TEXT,
    category TEXT DEFAULT 'General',
    tags TEXT,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    source TEXT DEFAULT 'manual', -- 'manual' | 'qr' | 'ocr' | 'import'
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE SET NULL
  );`,

  // 10b. Connection Messages (Text, Voice, Photos)
  `CREATE TABLE IF NOT EXISTS connection_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text', -- 'text' | 'voice' | 'photo'
    text_content TEXT,
    media_url TEXT,
    duration_seconds INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 6. Event Contacts
  `CREATE TABLE IF NOT EXISTS event_contacts (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(event_id, contact_id),
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE CASCADE,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 7. Public Profiles
  `CREATE TABLE IF NOT EXISTS public_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    is_public INTEGER NOT NULL DEFAULT 1,
    qr_visible INTEGER NOT NULL DEFAULT 1,
    show_phone INTEGER NOT NULL DEFAULT 0,
    show_email INTEGER NOT NULL DEFAULT 1,
    show_website INTEGER NOT NULL DEFAULT 1,
    show_services INTEGER NOT NULL DEFAULT 1,
    display_name TEXT,
    headline TEXT,
    bio TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 8. QR Tokens
  `CREATE TABLE IF NOT EXISTS qr_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    scan_count INTEGER NOT NULL DEFAULT 0,
    revoked_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 9. Connection Requests
  `CREATE TABLE IF NOT EXISTS connection_requests (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    event_id TEXT,
    event_name TEXT,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted' | 'rejected' | 'cancelled'
    responded_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE SET NULL
  );`,

  // 10b. Connection Messages (Text, Voice, Photos)
  `CREATE TABLE IF NOT EXISTS connection_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text', -- 'text' | 'voice' | 'photo'
    text_content TEXT,
    media_url TEXT,
    duration_seconds INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 10. Connections
  `CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    connected_user_id TEXT NOT NULL,
    event_id TEXT,
    event_name TEXT,
    meeting_notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, connected_user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (connected_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE SET NULL
  );`,

  // 10b. Connection Messages (Text, Voice, Photos)
  `CREATE TABLE IF NOT EXISTS connection_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text', -- 'text' | 'voice' | 'photo'
    text_content TEXT,
    media_url TEXT,
    duration_seconds INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 11. Meetings
  `CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT,
    contact_name TEXT NOT NULL,
    business_name TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    purpose TEXT NOT NULL,
    meeting_type TEXT NOT NULL DEFAULT 'Business Discussion',
    meeting_date TEXT NOT NULL, -- YYYY-MM-DD
    meeting_time TEXT NOT NULL, -- HH:MM
    scheduled_at TEXT NOT NULL, -- ISO UTC
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    location TEXT,
    meeting_link TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'upcoming', -- 'upcoming' | 'confirmed' | 'completed' | 'cancelled' | 'missed'
    timezone TEXT DEFAULT 'Asia/Kolkata',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL
  );`,

  // 12. Meeting Reminders
  `CREATE TABLE IF NOT EXISTS meeting_reminders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    meeting_id TEXT NOT NULL,
    minutes_before INTEGER NOT NULL,
    label TEXT,
    trigger_at TEXT NOT NULL, -- ISO UTC
    status TEXT NOT NULL DEFAULT 'scheduled', -- 'scheduled' | 'triggered' | 'snoozed' | 'dismissed' | 'cancelled'
    snooze_count INTEGER NOT NULL DEFAULT 0,
    last_triggered_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
  );`,

  // 13. Alarm Events
  `CREATE TABLE IF NOT EXISTS alarm_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    meeting_id TEXT NOT NULL,
    reminder_id TEXT NOT NULL,
    title TEXT NOT NULL,
    payload TEXT NOT NULL, -- JSON
    status TEXT NOT NULL DEFAULT 'ringing', -- 'ringing' | 'snoozed' | 'dismissed'
    triggered_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
    FOREIGN KEY (reminder_id) REFERENCES meeting_reminders(id) ON DELETE CASCADE
  );`,

  // 14. Snooze History
  `CREATE TABLE IF NOT EXISTS snooze_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    meeting_id TEXT NOT NULL,
    reminder_id TEXT NOT NULL,
    alarm_event_id TEXT,
    snooze_minutes INTEGER NOT NULL,
    snoozed_at TEXT NOT NULL DEFAULT (datetime('now')),
    next_trigger_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
    FOREIGN KEY (reminder_id) REFERENCES meeting_reminders(id) ON DELETE CASCADE
  );`,

  // 15. Follow-ups
  `CREATE TABLE IF NOT EXISTS followups (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT,
    lead_id TEXT,
    contact_name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    followup_date TEXT NOT NULL, -- YYYY-MM-DD
    followup_time TEXT NOT NULL, -- HH:MM
    notes TEXT,
    reminder_enabled INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'completed' | 'cancelled'
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL
  );`,

  // 16. Leads
  `CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT,
    lead_name TEXT NOT NULL,
    business_name TEXT,
    phone TEXT,
    email TEXT,
    required_service TEXT,
    business_requirements TEXT,
    estimated_value REAL NOT NULL DEFAULT 0,
    lead_source TEXT DEFAULT 'Networking',
    event_id TEXT,
    event_name TEXT,
    followup_date TEXT,
    status TEXT NOT NULL DEFAULT 'new_lead', -- 'new_lead' | 'contacted' | 'requirement_collected' | 'proposal_sent' | 'negotiation' | 'won' | 'lost'
    converted_customer_id TEXT,
    converted_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL,
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE SET NULL
  );`,

  // 10b. Connection Messages (Text, Voice, Photos)
  `CREATE TABLE IF NOT EXISTS connection_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text', -- 'text' | 'voice' | 'photo'
    text_content TEXT,
    media_url TEXT,
    duration_seconds INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 17. Customers
  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT,
    lead_id TEXT,
    full_name TEXT NOT NULL,
    business_name TEXT,
    phone TEXT,
    email TEXT,
    billing_address TEXT,
    city TEXT,
    state TEXT,
    gstin TEXT,
    total_revenue REAL NOT NULL DEFAULT 0,
    converted_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL,
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
  );`,

  // 18. Tasks
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT,
    lead_id TEXT,
    customer_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    due_date TEXT,
    priority TEXT NOT NULL DEFAULT 'medium', -- 'low' | 'medium' | 'high'
    status TEXT NOT NULL DEFAULT 'todo', -- 'todo' | 'in_progress' | 'done'
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 19. Notes
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    entity_type TEXT NOT NULL, -- 'contact' | 'lead' | 'customer' | 'event' | 'meeting'
    entity_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 20. Notifications
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL, -- 'connection_request' | 'alarm' | 'followup' | 'quotation' | 'invoice' | 'system'
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT,
    metadata TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 21. Products & Services Catalogue
  `CREATE TABLE IF NOT EXISTS products_services (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    sku TEXT,
    category TEXT DEFAULT 'Service',
    unit TEXT DEFAULT 'Unit',
    default_price REAL NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 18,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 22. Quotations
  `CREATE TABLE IF NOT EXISTS quotations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    quotation_number TEXT NOT NULL,
    base_number TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    parent_quotation_id TEXT,
    contact_id TEXT,
    lead_id TEXT,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    business_name TEXT,
    phone TEXT,
    email TEXT,
    billing_address TEXT,
    customer_gstin TEXT,
    customer_state TEXT,
    supplier_state TEXT,
    quotation_date TEXT NOT NULL,
    valid_until TEXT NOT NULL,
    prepared_by TEXT,
    from_details TEXT,
    currency TEXT NOT NULL DEFAULT 'INR',
    gst_mode TEXT NOT NULL DEFAULT 'cgst_sgst', -- 'cgst_sgst' | 'igst' | 'none'
    subtotal REAL NOT NULL DEFAULT 0,
    item_discount_total REAL NOT NULL DEFAULT 0,
    overall_discount REAL NOT NULL DEFAULT 0,
    taxable_amount REAL NOT NULL DEFAULT 0,
    cgst_amount REAL NOT NULL DEFAULT 0,
    sgst_amount REAL NOT NULL DEFAULT 0,
    igst_amount REAL NOT NULL DEFAULT 0,
    additional_charges REAL NOT NULL DEFAULT 0,
    grand_total REAL NOT NULL DEFAULT 0,
    payment_terms TEXT,
    terms_and_conditions TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'expired' | 'revised'
    share_token TEXT NOT NULL UNIQUE,
    sent_at TEXT,
    viewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 23. Quotation Items
  `CREATE TABLE IF NOT EXISTS quotation_items (
    id TEXT PRIMARY KEY,
    quotation_id TEXT NOT NULL,
    product_id TEXT,
    item_name TEXT NOT NULL,
    description TEXT,
    quantity REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 18,
    tax_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
  );`,

  // 24. Quotation Revisions
  `CREATE TABLE IF NOT EXISTS quotation_revisions (
    id TEXT PRIMARY KEY,
    quotation_id TEXT NOT NULL,
    base_number TEXT NOT NULL,
    version INTEGER NOT NULL,
    snapshot_json TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
  );`,

  // 25. Quotation Acceptances
  `CREATE TABLE IF NOT EXISTS quotation_acceptances (
    id TEXT PRIMARY KEY,
    quotation_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    decision TEXT NOT NULL, -- 'accepted' | 'rejected'
    customer_name TEXT,
    customer_comments TEXT,
    signature_text TEXT,
    ip_address TEXT,
    responded_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
  );`,

  // 26. Invoices
  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    invoice_number TEXT NOT NULL,
    quotation_id TEXT,
    customer_id TEXT,
    contact_id TEXT,
    customer_name TEXT NOT NULL,
    business_name TEXT,
    phone TEXT,
    email TEXT,
    billing_address TEXT,
    customer_gstin TEXT,
    invoice_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    gst_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
    subtotal REAL NOT NULL DEFAULT 0,
    discount_total REAL NOT NULL DEFAULT 0,
    taxable_amount REAL NOT NULL DEFAULT 0,
    cgst_amount REAL NOT NULL DEFAULT 0,
    sgst_amount REAL NOT NULL DEFAULT 0,
    igst_amount REAL NOT NULL DEFAULT 0,
    additional_charges REAL NOT NULL DEFAULT 0,
    grand_total REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    balance_due REAL NOT NULL DEFAULT 0,
    payment_terms TEXT,
    notes TEXT,
    from_details TEXT,
    document_type TEXT NOT NULL DEFAULT 'invoice', -- 'proforma' | 'invoice'
    hsn_code TEXT,
    status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled'
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL
  );`,

  // 27. Invoice Items
  `CREATE TABLE IF NOT EXISTS invoice_items (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL,
    product_id TEXT,
    item_name TEXT NOT NULL,
    description TEXT,
    quantity REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 18,
    tax_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
  );`,

  // 28. Payments
  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    invoice_id TEXT NOT NULL,
    payment_date TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'UPI', -- 'UPI' | 'Bank Transfer' | 'Card' | 'Cash' | 'Cheque'
    transaction_ref TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
  );`,

  // 29. Subscription Plans & Subscriptions
  `CREATE TABLE IF NOT EXISTS subscription_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    price_monthly REAL NOT NULL DEFAULT 0,
    price_yearly REAL NOT NULL DEFAULT 0,
    max_contacts INTEGER NOT NULL DEFAULT 100,
    max_quotations INTEGER NOT NULL DEFAULT 20,
    ai_enabled INTEGER NOT NULL DEFAULT 0,
    features_json TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`,

  `CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    plan_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'trial' | 'past_due' | 'cancelled'
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
  );`,

  // 30. Activity Logs
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    action TEXT NOT NULL,
    description TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // 31. Event Invites
  `CREATE TABLE IF NOT EXISTS event_invites (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted' | 'rejected'
    responded_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(event_id, recipient_id),
    FOREIGN KEY (event_id) REFERENCES networking_events(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // Indexes for multi-tenant isolation & fast queries
  `CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(user_id, phone);`,
  `CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(user_id, email);`,
  `CREATE INDEX IF NOT EXISTS idx_events_user_id ON networking_events(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_meetings_user_date ON meetings(user_id, meeting_date);`,
  `CREATE INDEX IF NOT EXISTS idx_reminders_trigger ON meeting_reminders(status, trigger_at);`,
  `CREATE INDEX IF NOT EXISTS idx_followups_user_date ON followups(user_id, followup_date, status);`,
  `CREATE INDEX IF NOT EXISTS idx_leads_user_status ON leads(user_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_user ON quotations(user_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);`,
  `CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_logs(user_id, created_at);`,

  // Admin Audit Logs
  `CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_user_id TEXT,
    complaint_id TEXT,
    details TEXT,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  // User Complaints & Reports
  `CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    complainant_id TEXT NOT NULL,
    reported_user_id TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('spam', 'fake_profile', 'harassment', 'fraud', 'other')),
    description TEXT NOT NULL,
    evidence_url TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'dismissed')),
    admin_note TEXT,
    resolved_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT,
    FOREIGN KEY (complainant_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_audit_admin ON admin_audit_logs(admin_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS idx_audit_target ON admin_audit_logs(target_user_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, created_at);`,
  `CREATE INDEX IF NOT EXISTS idx_complaints_reported ON complaints(reported_user_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_complaints_pair ON complaints(complainant_id, reported_user_id, status);`,
];

async function ensureAdminPortalMigrations(db: ReturnType<typeof getDb>) {
  const userCols = [
    `ALTER TABLE users ADD COLUMN suspended_reason TEXT`,
    `ALTER TABLE users ADD COLUMN suspended_at TEXT`,
    `ALTER TABLE users ADD COLUMN suspended_until TEXT`,
    `ALTER TABLE users ADD COLUMN deleted_at TEXT`,
  ];
  for (const sql of userCols) {
    try { await db.execute(sql); } catch {}
  }
  try {
    await db.execute(`CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_user_id TEXT,
      complaint_id TEXT,
      details TEXT,
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await db.execute(`CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      complainant_id TEXT NOT NULL,
      reported_user_id TEXT NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('spam', 'fake_profile', 'harassment', 'fraud', 'other')),
      description TEXT NOT NULL,
      evidence_url TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'dismissed')),
      admin_note TEXT,
      resolved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT,
      FOREIGN KEY (complainant_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_audit_admin ON admin_audit_logs(admin_id, created_at)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_audit_target ON admin_audit_logs(target_user_id, created_at)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, created_at)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_complaints_reported ON complaints(reported_user_id, status)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_complaints_pair ON complaints(complainant_id, reported_user_id, status)`);
    try { await db.execute(`ALTER TABLE invoices ADD COLUMN document_type TEXT NOT NULL DEFAULT 'invoice'`); } catch {}
    try { await db.execute(`ALTER TABLE invoices ADD COLUMN hsn_code TEXT`); } catch {}
    try { await db.execute(`ALTER TABLE invoices ADD COLUMN from_details TEXT`); } catch {}
  } catch {}
}

export async function initializeDatabase(): Promise<void> {
  const db = getDb();

  // Fast path: if core tables already exist, skip 40+ DDL round-trips on serverless cold starts
  try {
    await db.execute(`SELECT 1 FROM event_invites LIMIT 1`);
    await db.execute(`SELECT 1 FROM connection_messages LIMIT 1`);
    try {
      await db.execute(`SELECT event_time, reminder_sent FROM networking_events LIMIT 1`);
    } catch {
      try { await db.execute(`ALTER TABLE networking_events ADD COLUMN event_time TEXT`); } catch {}
      try { await db.execute(`ALTER TABLE networking_events ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0`); } catch {}
    }
    await ensureAdminPortalMigrations(db);
    return;
  } catch {
    // Tables not yet initialized; proceed with schema creation
  }

  const ddlStatements = SCHEMA_STATEMENTS.filter(
    (s) => !s.trim().toUpperCase().startsWith('PRAGMA')
  );

  try {
    await db.batch(ddlStatements, 'write');
  } catch {
    for (const sql of ddlStatements) {
      await db.execute(sql);
    }
  }

  // Safe migrations for existing databases
  try { await db.execute(`ALTER TABLE networking_events ADD COLUMN event_time TEXT`); } catch {}
  try { await db.execute(`ALTER TABLE networking_events ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execute(`ALTER TABLE users ADD COLUMN username TEXT`); } catch {}
  try { await db.execute(`ALTER TABLE users ADD COLUMN user_code TEXT`); } catch {}
  try { await db.execute(`ALTER TABLE users ADD COLUMN is_online INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execute(`ALTER TABLE users ADD COLUMN last_seen_at TEXT`); } catch {}
  try { await db.execute(`ALTER TABLE quotations ADD COLUMN from_details TEXT`); } catch {}
  try { await db.execute(`DELETE FROM meetings WHERE contact_name = 'Rajesh Kumar (Test)'`); } catch {}
  try { await db.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)`); } catch {}
  try { await db.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_user_code ON users(user_code)`); } catch {}

  const usersWithoutHandle = await db.execute(`SELECT id, full_name FROM users WHERE username IS NULL OR user_code IS NULL`);
  for (const row of usersWithoutHandle.rows) {
    const id = String(row.id);
    const base = String(row.full_name || 'user').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'user';
    const suffix = id.replace(/-/g, '').slice(0, 4);
    const username = `${base}_${suffix}`;
    const userCode = `LW-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    await db.execute({
      sql: `UPDATE users SET username = COALESCE(username, ?), user_code = COALESCE(user_code, ?) WHERE id = ?`,
      args: [username, userCode, id],
    });
  }

  // Seed default subscription plans if empty
  const existingPlans = await db.execute('SELECT COUNT(*) as cnt FROM subscription_plans');
  const count = Number(existingPlans.rows[0]?.cnt ?? 0);
  if (count === 0) {
    const plans = [
      {
        id: 'plan_free',
        name: 'Starter',
        price_monthly: 0,
        price_yearly: 0,
        max_contacts: 100,
        max_quotations: 15,
        ai_enabled: 0,
        features: JSON.stringify(['100 Contacts', 'QR Business Card', 'Meeting Alarms', '15 Quotations/mo']),
      },
      {
        id: 'plan_pro',
        name: 'Growth Pro',
        price_monthly: 499,
        price_yearly: 4990,
        max_contacts: 5000,
        max_quotations: 500,
        ai_enabled: 1,
        features: JSON.stringify(['5,000 Contacts', 'Unlimited Events', 'GST Quotations & Invoices', 'AI Assistant & OCR', 'Real-Time Sync']),
      },
      {
        id: 'plan_enterprise',
        name: 'Enterprise',
        price_monthly: 1499,
        price_yearly: 14990,
        max_contacts: 100000,
        max_quotations: 10000,
        ai_enabled: 1,
        features: JSON.stringify(['Unlimited Contacts', 'Custom Branding', 'Priority Support', 'Full Analytics & Exports']),
      },
    ];
    for (const p of plans) {
      await db.execute({
        sql: `INSERT INTO subscription_plans (id, name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled, features_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [p.id, p.name, p.price_monthly, p.price_yearly, p.max_contacts, p.max_quotations, p.ai_enabled, p.features],
      });
    }
  }

  await ensureAdminPortalMigrations(db);
}
