-- 071_account_requests.sql
-- Central request routing table:
--   1. Any account holder sends a request -> status = 'pending_admin' (visible in Admin > Received Requests)
--   2. Admin allots / forwards / sends requests to mapped account(s) -> status = 'allotted' (visible in target account > Received Requests)
--   3. Recipient marks completed / declined (or sender cancels) -> status in ('completed', 'declined', 'cancelled') (visible in Past Requests)

CREATE TABLE IF NOT EXISTS public.account_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_account_type TEXT NOT NULL DEFAULT 'personal',
  sender_display_name TEXT,
  sender_username TEXT,
  sender_contact_phone TEXT,
  sender_contact_email TEXT,
  recipient_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_account_type TEXT,
  recipient_display_name TEXT,
  recipient_username TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  urgency TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending_admin',
  parent_request_id UUID REFERENCES public.account_requests(id) ON DELETE SET NULL,
  admin_note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  allotted_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_account_requests_sender
  ON public.account_requests(sender_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_requests_recipient
  ON public.account_requests(recipient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_requests_status
  ON public.account_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_requests_parent
  ON public.account_requests(parent_request_id);

ALTER TABLE public.account_requests ENABLE ROW LEVEL SECURITY;

-- Users can read requests they sent or received
DROP POLICY IF EXISTS "account_requests_select_own" ON public.account_requests;
CREATE POLICY "account_requests_select_own"
  ON public.account_requests
  FOR SELECT
  USING (auth.uid() = sender_user_id OR auth.uid() = recipient_user_id);

-- Users can insert their own requests
DROP POLICY IF EXISTS "account_requests_insert_own" ON public.account_requests;
CREATE POLICY "account_requests_insert_own"
  ON public.account_requests
  FOR INSERT
  WITH CHECK (auth.uid() = sender_user_id);

-- Recipients can update status on requests sent to them; senders can cancel their own pending requests
DROP POLICY IF EXISTS "account_requests_update_own" ON public.account_requests;
CREATE POLICY "account_requests_update_own"
  ON public.account_requests
  FOR UPDATE
  USING (auth.uid() = sender_user_id OR auth.uid() = recipient_user_id);
