-- Restrict profile visibility to yourself and members of your leagues.
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Players can view their own and league profiles" ON public.profiles;
CREATE POLICY "Players can view their own and league profiles" ON public.profiles
FOR SELECT TO authenticated USING (
  auth.uid() IS NOT NULL AND (
    id = (SELECT auth.uid()) OR EXISTS (
      SELECT 1 FROM public.league_members lm
      WHERE lm.user_id = profiles.id AND public.is_league_member((SELECT auth.uid()), lm.league_id)
    )
  )
);

-- Activity events and derived competition records are server-generated.
-- The taunt, scoring, scheduling and membership RPCs run with their authorized
-- server privileges; browser roles should never be able to fabricate rows.
DROP POLICY IF EXISTS "league_events_league_member_insert" ON public.league_events;
DROP POLICY IF EXISTS "League members can insert own events" ON public.league_events;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.league_events,
  public.league_members, public.weekly_scores, public.scoring_events,
  public.matchups, public.season_standings, public.powerups,
  public.task_instances, public.weeks, public.leaderboard_week_results,
  public.punishment_options, public.punishment_spins, public.punishments,
  public.task_templates FROM PUBLIC, anon, authenticated;
