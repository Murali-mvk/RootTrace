-- RootTrace Safe Incremental Supabase Migration
-- Preserves all existing tables and records:
--   profiles, investigations, evidence, possible_causes, solutions, verification_steps

-- 1. Safely extend existing tables with missing columns needed by the RootTrace UI
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE public.investigations
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Application error',
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'Medium',
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'Not specified',
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'Not specified',
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS root_cause text NOT NULL DEFAULT 'Not identified yet',
  ADD COLUMN IF NOT EXISTS analysis jsonb,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS investigations_code_uidx
  ON public.investigations (code)
  WHERE code IS NOT NULL;

CREATE INDEX IF NOT EXISTS investigations_user_created_idx
  ON public.investigations (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS evidence_investigation_idx
  ON public.evidence (investigation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS possible_causes_investigation_idx
  ON public.possible_causes (investigation_id, rank ASC);

CREATE INDEX IF NOT EXISTS solutions_investigation_idx
  ON public.solutions (investigation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS verification_steps_solution_idx
  ON public.verification_steps (solution_id, created_at ASC);

-- 2. Auto-create/sync profile on auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
    updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Investigation chat messages
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id uuid NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_investigation_idx
  ON public.chat_messages (investigation_id, created_at ASC);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own chat messages" ON public.chat_messages;
CREATE POLICY "Users manage own chat messages"
  ON public.chat_messages
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 4. Explorer entities
CREATE TABLE IF NOT EXISTS public.entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id uuid NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('person', 'organization', 'location', 'event', 'document', 'system', 'other')),
  description text NOT NULL DEFAULT '',
  confidence numeric CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 100)),
  is_ai_generated boolean NOT NULL DEFAULT false,
  evidence_ids uuid[] NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entities_investigation_idx
  ON public.entities (investigation_id, created_at ASC);

ALTER TABLE public.entities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own entities" ON public.entities;
CREATE POLICY "Users manage own entities"
  ON public.entities
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 5. Explorer entity relationships
CREATE TABLE IF NOT EXISTS public.entity_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id uuid NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_entity_id uuid NOT NULL REFERENCES public.entities(id) ON DELETE CASCADE,
  target_entity_id uuid NOT NULL REFERENCES public.entities(id) ON DELETE CASCADE,
  relationship_type text NOT NULL,
  description text NOT NULL DEFAULT '',
  confidence numeric CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 100)),
  is_ai_generated boolean NOT NULL DEFAULT false,
  evidence_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entity_relationships_investigation_idx
  ON public.entity_relationships (investigation_id, created_at ASC);

ALTER TABLE public.entity_relationships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own entity relationships" ON public.entity_relationships;
CREATE POLICY "Users manage own entity relationships"
  ON public.entity_relationships
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 6. Investigation reports
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id uuid NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_ai_generated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_investigation_idx
  ON public.reports (investigation_id, created_at DESC);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own reports" ON public.reports;
CREATE POLICY "Users manage own reports"
  ON public.reports
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 7. Activity logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id uuid REFERENCES public.investigations(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_logs_user_created_idx
  ON public.activity_logs (user_id, created_at DESC);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own activity logs" ON public.activity_logs;
CREATE POLICY "Users manage own activity logs"
  ON public.activity_logs
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 8. Private Storage Bucket & RLS Policies for roottrace-evidence
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('roottrace-evidence', 'roottrace-evidence', false, 10485760)
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = 10485760;

DROP POLICY IF EXISTS "Users read own evidence objects" ON storage.objects;
CREATE POLICY "Users read own evidence objects"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'roottrace-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "Users upload own evidence objects" ON storage.objects;
CREATE POLICY "Users upload own evidence objects"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'roottrace-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "Users update own evidence objects" ON storage.objects;
CREATE POLICY "Users update own evidence objects"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'roottrace-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'roottrace-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "Users delete own evidence objects" ON storage.objects;
CREATE POLICY "Users delete own evidence objects"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'roottrace-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

