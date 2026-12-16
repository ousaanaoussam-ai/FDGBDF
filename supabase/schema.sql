-- ============================================================================
-- حسابنا (Hsabna) — Complete Supabase Schema, Passwordless-Email Auth,
-- Private Activation Codes, Audit Logs, Notifications, RLS & Realtime
-- ============================================================================
-- Run this entire script inside the Supabase SQL Editor.
-- IMPORTANT: Replace the 3 activation code strings in Section 9 with your own
-- private one-time codes before running, and share each code privately with
-- its owner (Oussama, Houssam, Hamza).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Public Profile Metadata for the 3 Permanent Friends (Zero email columns)
CREATE TABLE IF NOT EXISTS public.group_members (
  friend_id TEXT PRIMARY KEY CHECK (friend_id IN ('oussama', 'houssam', 'hamza')),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  avatar_url TEXT,
  activated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Private Server-Only Credentials & Auth Tables (Blocked from client RLS)
CREATE TABLE IF NOT EXISTS public.member_credentials (
  friend_id TEXT PRIMARY KEY REFERENCES public.group_members(friend_id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.activation_codes (
  friend_id TEXT PRIMARY KEY REFERENCES public.group_members(friend_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id TEXT NOT NULL REFERENCES public.group_members(friend_id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_token_hash ON public.app_sessions (token_hash);

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rate_key TEXT UNIQUE NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ
);

-- 3. Transactions & Splits Tables
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_tx_id TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('shared', 'paid_for', 'loan', 'repayment')),
  amount_centimes INTEGER NOT NULL CHECK (amount_centimes > 0),
  payer_id TEXT NOT NULL REFERENCES public.group_members(friend_id),
  category TEXT NOT NULL CHECK (category IN ('coffee', 'food', 'taxi', 'groceries', 'entertainment', 'loan', 'other')),
  description TEXT NOT NULL CHECK (char_length(trim(description)) > 0),
  notes TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL REFERENCES public.group_members(friend_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at ON public.transactions (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_payer_id ON public.transactions (payer_id);

CREATE TABLE IF NOT EXISTS public.transaction_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES public.group_members(friend_id),
  share_centimes INTEGER NOT NULL CHECK (share_centimes >= 0),
  UNIQUE (transaction_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_splits_transaction_id ON public.transaction_splits (transaction_id);

-- 4. Audit Logs Table (Modification & Deletion History)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  actor_id TEXT NOT NULL REFERENCES public.group_members(friend_id),
  summary_ar TEXT NOT NULL,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tx_id ON public.audit_logs (transaction_id);

-- 5. In-App Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id TEXT NOT NULL REFERENCES public.group_members(friend_id),
  actor_id TEXT NOT NULL REFERENCES public.group_members(friend_id),
  event_type TEXT NOT NULL CHECK (event_type IN ('expense', 'debt', 'repayment', 'edited', 'deleted')),
  message_ar TEXT NOT NULL,
  transaction_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications (recipient_id, created_at DESC);

-- 6. Session Verification Helper (Reads x-hsabna-token HTTP header safely)
CREATE OR REPLACE FUNCTION public.current_friend_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
STABLE
AS $$
DECLARE
  v_headers JSONB;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_friend_id TEXT;
BEGIN
  BEGIN
    v_headers := NULLIF(current_setting('request.headers', true), '')::JSONB;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;

  IF v_headers IS NULL THEN
    RETURN NULL;
  END IF;

  v_raw_token := v_headers ->> 'x-hsabna-token';
  IF v_raw_token IS NULL OR char_length(trim(v_raw_token)) < 16 THEN
    RETURN NULL;
  END IF;

  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  SELECT s.friend_id
  INTO v_friend_id
  FROM public.app_sessions s
  WHERE s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > NOW()
  LIMIT 1;

  RETURN v_friend_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_hsabna_member()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.current_friend_id() IS NOT NULL;
$$;

-- Helper: Format centimes as Moroccan Dirham in SQL notifications
CREATE OR REPLACE FUNCTION public.format_dh_sql(p_centimes INTEGER)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_abs INTEGER := ABS(p_centimes);
  v_whole INTEGER := v_abs / 100;
  v_rem INTEGER := v_abs % 100;
BEGIN
  IF v_rem = 0 THEN
    RETURN v_whole::TEXT || ' درهم';
  END IF;
  RETURN v_whole::TEXT || '.' || lpad(v_rem::TEXT, 2, '0') || ' درهم';
END;
$$;

-- 7. Atomic RPCs (Transactions + Audit Logs + Notifications + Profile Avatar)
CREATE OR REPLACE FUNCTION public.upsert_transaction_with_splits(
  p_id UUID,
  p_client_tx_id TEXT,
  p_type TEXT,
  p_amount_centimes INTEGER,
  p_payer_id TEXT,
  p_category TEXT,
  p_description TEXT,
  p_notes TEXT,
  p_occurred_at TIMESTAMPTZ,
  p_created_by TEXT,
  p_splits JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor TEXT;
  v_actor_name TEXT;
  v_tx_id UUID;
  v_existing RECORD;
  v_old_splits JSONB;
  v_split JSONB;
  v_split_sum INTEGER := 0;
  v_is_edit BOOLEAN := FALSE;
  v_part_id TEXT;
  v_share INTEGER;
  v_msg TEXT;
BEGIN
  v_actor := public.current_friend_id();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: valid session required';
  END IF;

  SELECT name_ar INTO v_actor_name FROM public.group_members WHERE friend_id = v_actor;

  IF p_amount_centimes IS NULL OR p_amount_centimes <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero centimes';
  END IF;

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_sum := v_split_sum + COALESCE((v_split ->> 'share_centimes')::INTEGER, 0);
  END LOOP;

  IF v_split_sum <> p_amount_centimes THEN
    RAISE EXCEPTION 'Sum of split centimes (%) must equal transaction amount (%)', v_split_sum, p_amount_centimes;
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transactions WHERE id = p_id;
    IF FOUND THEN
      IF v_existing.created_by <> v_actor THEN
        RAISE EXCEPTION 'Unauthorized: only the creator can edit this transaction';
      END IF;
      v_is_edit := TRUE;

      SELECT COALESCE(jsonb_agg(jsonb_build_object('participant_id', participant_id, 'share_centimes', share_centimes)), '[]'::JSONB)
      INTO v_old_splits
      FROM public.transaction_splits
      WHERE transaction_id = p_id;

      UPDATE public.transactions
      SET
        type = p_type,
        amount_centimes = p_amount_centimes,
        payer_id = p_payer_id,
        category = p_category,
        description = trim(p_description),
        notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
        occurred_at = p_occurred_at,
        updated_at = NOW()
      WHERE id = p_id
      RETURNING id INTO v_tx_id;

      DELETE FROM public.transaction_splits WHERE transaction_id = v_tx_id;
    END IF;
  END IF;

  IF NOT v_is_edit THEN
    -- Idempotent check by client_tx_id
    SELECT id INTO v_tx_id FROM public.transactions WHERE client_tx_id = p_client_tx_id;
    IF v_tx_id IS NOT NULL THEN
      RETURN v_tx_id;
    END IF;

    INSERT INTO public.transactions (
      client_tx_id,
      type,
      amount_centimes,
      payer_id,
      category,
      description,
      notes,
      occurred_at,
      created_by
    )
    VALUES (
      p_client_tx_id,
      p_type,
      p_amount_centimes,
      p_payer_id,
      p_category,
      trim(p_description),
      NULLIF(trim(COALESCE(p_notes, '')), ''),
      p_occurred_at,
      v_actor
    )
    RETURNING id INTO v_tx_id;
  END IF;

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    INSERT INTO public.transaction_splits (transaction_id, participant_id, share_centimes)
    VALUES (
      v_tx_id,
      v_split ->> 'participant_id',
      (v_split ->> 'share_centimes')::INTEGER
    );
  END LOOP;

  -- Audit log
  INSERT INTO public.audit_logs (transaction_id, action, actor_id, summary_ar, old_data, new_data)
  VALUES (
    v_tx_id,
    CASE WHEN v_is_edit THEN 'update' ELSE 'create' END,
    v_actor,
    CASE
      WHEN v_is_edit THEN v_actor_name || ' عدل العملية: ' || trim(p_description) || ' (' || public.format_dh_sql(p_amount_centimes) || ')'
      ELSE v_actor_name || ' سجل عملية جديدة: ' || trim(p_description) || ' (' || public.format_dh_sql(p_amount_centimes) || ')'
    END,
    CASE WHEN v_is_edit THEN jsonb_build_object(
      'type', v_existing.type,
      'amount_centimes', v_existing.amount_centimes,
      'payer_id', v_existing.payer_id,
      'description', v_existing.description,
      'splits', v_old_splits
    ) ELSE NULL END,
    jsonb_build_object(
      'type', p_type,
      'amount_centimes', p_amount_centimes,
      'payer_id', p_payer_id,
      'description', trim(p_description),
      'splits', p_splits
    )
  );

  -- Create in-app notifications for affected friends
  IF v_is_edit THEN
    INSERT INTO public.notifications (recipient_id, actor_id, event_type, message_ar, transaction_id)
    SELECT gm.friend_id, v_actor, 'edited',
      v_actor_name || ' عدل عملية: ' || trim(p_description) || ' (' || public.format_dh_sql(p_amount_centimes) || ')',
      v_tx_id
    FROM public.group_members gm
    WHERE gm.friend_id <> v_actor;
  ELSE
    FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
    LOOP
      v_part_id := v_split ->> 'participant_id';
      v_share := (v_split ->> 'share_centimes')::INTEGER;
      IF v_share > 0 THEN
        IF p_type = 'repayment' AND v_part_id <> v_actor THEN
          INSERT INTO public.notifications (recipient_id, actor_id, event_type, message_ar, transaction_id)
          VALUES (
            v_part_id,
            v_actor,
            'repayment',
            v_actor_name || ' رجع ليك ' || public.format_dh_sql(v_share),
            v_tx_id
          );
        ELSIF p_type = 'loan' AND v_part_id <> p_payer_id THEN
          INSERT INTO public.notifications (recipient_id, actor_id, event_type, message_ar, transaction_id)
          VALUES (
            v_part_id,
            v_actor,
            'debt',
            (SELECT name_ar FROM public.group_members WHERE friend_id = p_payer_id) || ' سلف ليك ' || public.format_dh_sql(v_share),
            v_tx_id
          );
        ELSIF (p_type = 'shared' OR p_type = 'paid_for') AND v_part_id <> p_payer_id THEN
          INSERT INTO public.notifications (recipient_id, actor_id, event_type, message_ar, transaction_id)
          VALUES (
            v_part_id,
            v_actor,
            CASE WHEN p_type = 'paid_for' THEN 'debt' ELSE 'expense' END,
            (SELECT name_ar FROM public.group_members WHERE friend_id = p_payer_id) || ' خلص عليك ' || public.format_dh_sql(v_share) || ' (' || trim(p_description) || ')',
            v_tx_id
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN v_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_transaction_with_audit(p_tx_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor TEXT;
  v_actor_name TEXT;
  v_existing RECORD;
  v_old_splits JSONB;
BEGIN
  v_actor := public.current_friend_id();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: valid session required';
  END IF;

  SELECT * INTO v_existing FROM public.transactions WHERE id = p_tx_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_existing.created_by <> v_actor THEN
    RAISE EXCEPTION 'Unauthorized: only the creator can delete this transaction';
  END IF;

  SELECT name_ar INTO v_actor_name FROM public.group_members WHERE friend_id = v_actor;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('participant_id', participant_id, 'share_centimes', share_centimes)), '[]'::JSONB)
  INTO v_old_splits
  FROM public.transaction_splits
  WHERE transaction_id = p_tx_id;

  INSERT INTO public.audit_logs (transaction_id, action, actor_id, summary_ar, old_data)
  VALUES (
    p_tx_id,
    'delete',
    v_actor,
    v_actor_name || ' مسح العملية: ' || v_existing.description || ' (' || public.format_dh_sql(v_existing.amount_centimes) || ')',
    jsonb_build_object(
      'type', v_existing.type,
      'amount_centimes', v_existing.amount_centimes,
      'payer_id', v_existing.payer_id,
      'description', v_existing.description,
      'splits', v_old_splits
    )
  );

  INSERT INTO public.notifications (recipient_id, actor_id, event_type, message_ar, transaction_id)
  SELECT gm.friend_id, v_actor, 'deleted',
    v_actor_name || ' مسح عملية: ' || v_existing.description || ' (' || public.format_dh_sql(v_existing.amount_centimes) || ')',
    p_tx_id
  FROM public.group_members gm
  WHERE gm.friend_id <> v_actor;

  DELETE FROM public.transactions WHERE id = p_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_avatar(p_avatar_url TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor TEXT;
BEGIN
  v_actor := public.current_friend_id();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.group_members
  SET avatar_url = NULLIF(trim(COALESCE(p_avatar_url, '')), ''),
      updated_at = NOW()
  WHERE friend_id = v_actor;
END;
$$;

-- 8. Strict Row Level Security & Grants
REVOKE ALL ON public.group_members FROM anon, public;
REVOKE ALL ON public.member_credentials FROM anon, authenticated, public;
REVOKE ALL ON public.activation_codes FROM anon, authenticated, public;
REVOKE ALL ON public.app_sessions FROM anon, authenticated, public;
REVOKE ALL ON public.auth_rate_limits FROM anon, authenticated, public;
REVOKE ALL ON public.transactions FROM anon, public;
REVOKE ALL ON public.transaction_splits FROM anon, public;
REVOKE ALL ON public.audit_logs FROM anon, public;
REVOKE ALL ON public.notifications FROM anon, public;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.group_members TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transaction_splits TO anon, authenticated;
GRANT SELECT ON public.audit_logs TO anon, authenticated;
GRANT SELECT, UPDATE ON public.notifications TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_friend_id() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_hsabna_member() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_transaction_with_splits(
  UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB
) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_transaction_with_audit(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_my_avatar(TEXT) TO anon, authenticated;

ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activation_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles readable by active members" ON public.group_members;
CREATE POLICY "Public profiles readable by active members"
  ON public.group_members FOR SELECT
  USING (public.is_hsabna_member());

DROP POLICY IF EXISTS "Members can view transactions" ON public.transactions;
CREATE POLICY "Members can view transactions"
  ON public.transactions FOR SELECT
  USING (public.is_hsabna_member());

DROP POLICY IF EXISTS "Members can insert own transactions" ON public.transactions;
CREATE POLICY "Members can insert own transactions"
  ON public.transactions FOR INSERT
  WITH CHECK (public.is_hsabna_member() AND created_by = public.current_friend_id());

DROP POLICY IF EXISTS "Creators can update own transactions" ON public.transactions;
CREATE POLICY "Creators can update own transactions"
  ON public.transactions FOR UPDATE
  USING (public.is_hsabna_member() AND created_by = public.current_friend_id())
  WITH CHECK (public.is_hsabna_member() AND created_by = public.current_friend_id());

DROP POLICY IF EXISTS "Creators can delete own transactions" ON public.transactions;
CREATE POLICY "Creators can delete own transactions"
  ON public.transactions FOR DELETE
  USING (public.is_hsabna_member() AND created_by = public.current_friend_id());

DROP POLICY IF EXISTS "Members can view splits" ON public.transaction_splits;
CREATE POLICY "Members can view splits"
  ON public.transaction_splits FOR SELECT
  USING (public.is_hsabna_member());

DROP POLICY IF EXISTS "Members can view audit logs" ON public.audit_logs;
CREATE POLICY "Members can view audit logs"
  ON public.audit_logs FOR SELECT
  USING (public.is_hsabna_member());

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications FOR SELECT
  USING (public.is_hsabna_member() AND recipient_id = public.current_friend_id());

DROP POLICY IF EXISTS "Users can mark own notifications read" ON public.notifications;
CREATE POLICY "Users can mark own notifications read"
  ON public.notifications FOR UPDATE
  USING (public.is_hsabna_member() AND recipient_id = public.current_friend_id())
  WITH CHECK (public.is_hsabna_member() AND recipient_id = public.current_friend_id());

-- 9. Seed the 3 Permanent Friends & Private Single-Use Activation Codes
INSERT INTO public.group_members (friend_id, name_ar, name_en)
VALUES
  ('oussama', 'أسامة', 'Oussama'),
  ('houssam', 'حسام', 'Houssam'),
  ('hamza',   'حمزة',  'Hamza')
ON CONFLICT (friend_id) DO UPDATE
  SET name_ar = EXCLUDED.name_ar,
      name_en = EXCLUDED.name_en;

-- IMPORTANT: Replace the 3 placeholder strings below with 3 private one-time
-- activation codes BEFORE running in Supabase SQL Editor.
-- Share each code privately with its owner so they can set their own password.
INSERT INTO public.activation_codes (friend_id, code_hash, used_at)
VALUES
  ('oussama', encode(digest('OUSSAMA_PRIVATE_CODE_2026', 'sha256'), 'hex'), NULL),
  ('houssam', encode(digest('HOUSSAM_PRIVATE_CODE_2026', 'sha256'), 'hex'), NULL),
  ('hamza',   encode(digest('HAMZA_PRIVATE_CODE_2026', 'sha256'), 'hex'), NULL)
ON CONFLICT (friend_id) DO UPDATE
  SET code_hash = EXCLUDED.code_hash,
      used_at = NULL;

-- 10. Realtime Publication
ALTER TABLE public.transactions REPLICA IDENTITY FULL;
ALTER TABLE public.transaction_splits REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.group_members REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['transactions', 'transaction_splits', 'notifications', 'group_members']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END;
$$;
