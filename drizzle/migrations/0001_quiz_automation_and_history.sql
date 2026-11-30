CREATE TABLE public.daily_quiz_jobs (
  quiz_date date PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'paused')),
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  rate_limit_failures integer NOT NULL DEFAULT 0,
  pause_reason text,
  error_category text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.daily_quiz_jobs TO service_role;
ALTER TABLE public.daily_quiz_jobs ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_legacy_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  quiz_date date NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  score numeric NOT NULL DEFAULT 0,
  total integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  completed_on date,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, quiz_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_legacy_progress TO authenticated;
GRANT ALL ON public.user_legacy_progress TO service_role;
ALTER TABLE public.user_legacy_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Learners read their restored history" ON public.user_legacy_progress
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Learners restore their own history" ON public.user_legacy_progress
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Learners update their restored history" ON public.user_legacy_progress
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Learners remove their restored history" ON public.user_legacy_progress
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX user_legacy_progress_user_date_idx ON public.user_legacy_progress (user_id, quiz_date DESC);

CREATE OR REPLACE FUNCTION public.claim_daily_quiz_run(_quiz_date date, _allow_paused_probe boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claimed_date date;
BEGIN
  INSERT INTO public.daily_quiz_jobs (quiz_date, status, lease_expires_at, attempts, updated_at)
  VALUES (_quiz_date, 'running', now() + interval '3 minutes', 1, now())
  ON CONFLICT (quiz_date) DO UPDATE
    SET status = 'running',
        lease_expires_at = now() + interval '3 minutes',
        attempts = public.daily_quiz_jobs.attempts + 1,
        updated_at = now()
    WHERE public.daily_quiz_jobs.status = 'pending'
       OR (public.daily_quiz_jobs.status = 'running' AND public.daily_quiz_jobs.lease_expires_at < now())
       OR (public.daily_quiz_jobs.status = 'paused' AND _allow_paused_probe
           AND public.daily_quiz_jobs.pause_reason IN ('credit_or_policy', 'rate_limit'))
  RETURNING quiz_date INTO claimed_date;
  RETURN claimed_date IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_daily_quiz_run(date, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_quiz_run(date, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_daily_quiz_run(_quiz_date date, _questions jsonb, _model text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.daily_quizzes (quiz_date, questions, model, generated_at)
  VALUES (_quiz_date, _questions, _model, now())
  ON CONFLICT (quiz_date) DO NOTHING;
  UPDATE public.daily_quiz_jobs
    SET status = 'completed', lease_expires_at = NULL, pause_reason = NULL,
        error_category = NULL, updated_at = now()
    WHERE quiz_date = _quiz_date;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_daily_quiz_run(date, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_daily_quiz_run(date, jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION public.fail_daily_quiz_run(_quiz_date date, _failure_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _failure_kind NOT IN ('credit_or_policy', 'provider_denied', 'rate_limit', 'transient') THEN
    RAISE EXCEPTION 'Unsupported daily quiz failure category';
  END IF;
  UPDATE public.daily_quiz_jobs
    SET rate_limit_failures = rate_limit_failures + CASE WHEN _failure_kind = 'rate_limit' THEN 1 ELSE 0 END,
        status = CASE
          WHEN _failure_kind IN ('credit_or_policy', 'provider_denied') THEN 'paused'
          WHEN _failure_kind = 'rate_limit' AND rate_limit_failures + 1 >= 3 THEN 'paused'
          ELSE 'pending'
        END,
        pause_reason = CASE
          WHEN _failure_kind IN ('credit_or_policy', 'provider_denied') THEN _failure_kind
          WHEN _failure_kind = 'rate_limit' AND rate_limit_failures + 1 >= 3 THEN 'rate_limit'
          ELSE NULL
        END,
        error_category = _failure_kind,
        lease_expires_at = NULL,
        updated_at = now()
    WHERE quiz_date = _quiz_date;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_daily_quiz_run(date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_daily_quiz_run(date, text) TO service_role;