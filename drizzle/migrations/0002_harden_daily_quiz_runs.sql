CREATE OR REPLACE FUNCTION public.claim_daily_quiz_run(
  _quiz_date date,
  _allow_paused_probe boolean,
  _allow_manual_provider_retry boolean
)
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
       OR (public.daily_quiz_jobs.status = 'paused' AND _allow_manual_provider_retry
           AND public.daily_quiz_jobs.pause_reason = 'provider_denied')
  RETURNING quiz_date INTO claimed_date;
  RETURN claimed_date IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_daily_quiz_run(date, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_quiz_run(date, boolean, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.fail_daily_quiz_run(_quiz_date date, _failure_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _failure_kind NOT IN ('credit_or_policy', 'provider_denied', 'rate_limit', 'transient', 'unknown_outcome') THEN
    RAISE EXCEPTION 'Unsupported daily quiz failure category';
  END IF;
  UPDATE public.daily_quiz_jobs
    SET rate_limit_failures = rate_limit_failures + CASE WHEN _failure_kind = 'rate_limit' THEN 1 ELSE 0 END,
        status = CASE
          WHEN _failure_kind IN ('credit_or_policy', 'provider_denied', 'unknown_outcome') THEN 'paused'
          WHEN _failure_kind = 'rate_limit' AND rate_limit_failures + 1 >= 3 THEN 'paused'
          ELSE 'pending'
        END,
        pause_reason = CASE
          WHEN _failure_kind IN ('credit_or_policy', 'provider_denied', 'unknown_outcome') THEN _failure_kind
          WHEN _failure_kind = 'rate_limit' AND rate_limit_failures + 1 >= 3 THEN 'rate_limit'
          ELSE NULL
        END,
        error_category = _failure_kind,
        lease_expires_at = NULL,
        updated_at = now()
    WHERE quiz_date = _quiz_date;
END;
$$;