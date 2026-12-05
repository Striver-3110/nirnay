ALTER TABLE public.daily_quizzes
  ADD COLUMN briefing jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.complete_daily_quiz_run(
  _quiz_date date,
  _questions jsonb,
  _briefing jsonb,
  _model text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.daily_quizzes (quiz_date, questions, briefing, model, generated_at)
  VALUES (_quiz_date, _questions, _briefing, _model, now())
  ON CONFLICT (quiz_date) DO NOTHING;
  UPDATE public.daily_quiz_jobs
    SET status = 'completed', lease_expires_at = NULL, pause_reason = NULL,
        error_category = NULL, updated_at = now()
    WHERE quiz_date = _quiz_date;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_daily_quiz_run(date, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_daily_quiz_run(date, jsonb, jsonb, text) TO service_role;