CREATE TABLE public.daily_quizzes (
  quiz_date date PRIMARY KEY,
  questions jsonb NOT NULL,
  model text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.daily_quizzes TO anon, authenticated;
GRANT ALL ON public.daily_quizzes TO service_role;
ALTER TABLE public.daily_quizzes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Daily quizzes are public to read" ON public.daily_quizzes
  FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.user_daily_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  quiz_date date NOT NULL REFERENCES public.daily_quizzes(quiz_date) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed boolean NOT NULL DEFAULT false,
  completed_on date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, quiz_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_daily_progress TO authenticated;
GRANT ALL ON public.user_daily_progress TO service_role;
ALTER TABLE public.user_daily_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Learners read their own progress" ON public.user_daily_progress
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Learners create their own progress" ON public.user_daily_progress
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Learners update their own progress" ON public.user_daily_progress
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Learners remove their own progress" ON public.user_daily_progress
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX user_daily_progress_user_date_idx ON public.user_daily_progress (user_id, quiz_date DESC);