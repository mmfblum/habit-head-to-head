-- Beta tester feedback is private to its author and the project administrator.
CREATE TABLE IF NOT EXISTS public.beta_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('bug','suggestion','account')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 10 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.beta_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.beta_feedback FROM PUBLIC, anon, authenticated;
GRANT INSERT(user_id,category,body) ON public.beta_feedback TO authenticated;
DROP POLICY IF EXISTS "Signed-in testers can submit their own feedback" ON public.beta_feedback;
CREATE POLICY "Signed-in testers can submit their own feedback" ON public.beta_feedback
FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);
CREATE INDEX IF NOT EXISTS beta_feedback_user_id_idx ON public.beta_feedback(user_id);
