-- Restrict invitation discovery to league members; join_league_by_code remains the public-to-members RPC.
DROP POLICY IF EXISTS "Authenticated users can find leagues by invite code" ON public.leagues;
REVOKE EXECUTE ON FUNCTION public.generate_task_instances_for_user(uuid,uuid) FROM PUBLIC, anon, authenticated;

-- Existing records cannot be moved to a different day, user, or competition.
-- Future dates may not be scored, even within the currently open week.
CREATE OR REPLACE FUNCTION public.guard_checkin_identity_and_date()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE local_today date;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id IS DISTINCT FROM OLD.id OR
     NEW.user_id IS DISTINCT FROM OLD.user_id OR
     NEW.task_instance_id IS DISTINCT FROM OLD.task_instance_id OR
     NEW.checkin_date IS DISTINCT FROM OLD.checkin_date) THEN
    RAISE EXCEPTION 'Check-in identity cannot be changed' USING ERRCODE = '22023';
  END IF;
  SELECT (now() AT TIME ZONE coalesce(p.timezone, 'America/New_York'))::date
  INTO local_today
  FROM public.task_instances ti JOIN public.seasons s ON s.id=ti.season_id
  JOIN public.leagues l ON l.id=s.league_id
  LEFT JOIN public.profiles p ON p.id=l.created_by
  WHERE ti.id=NEW.task_instance_id;
  IF NEW.checkin_date > local_today THEN
    RAISE EXCEPTION 'Future check-ins are not allowed' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_checkin_identity_and_date() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_checkin_identity_and_date ON public.daily_checkins;
CREATE TRIGGER guard_checkin_identity_and_date BEFORE INSERT OR UPDATE ON public.daily_checkins
FOR EACH ROW EXECUTE FUNCTION public.guard_checkin_identity_and_date();

DROP POLICY IF EXISTS "Users can update own checkins" ON public.daily_checkins;
CREATE POLICY "Users can update own checkins" ON public.daily_checkins FOR UPDATE TO authenticated
USING (auth.uid()=user_id AND public.can_access_checkin(auth.uid(),task_instance_id))
WITH CHECK (auth.uid()=user_id AND public.can_access_checkin(auth.uid(),task_instance_id));

-- Replacing a draft scorecard must be one transaction. If validation or an
-- insert fails, the previous scorecard is retained.
CREATE OR REPLACE FUNCTION public.replace_draft_task_configs(_season_id uuid, _configs jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE target_league uuid; target_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  SELECT league_id,status::text INTO target_league,target_status FROM public.seasons WHERE id=_season_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_league_admin(auth.uid(),target_league) THEN
    RAISE EXCEPTION 'Not authorized to edit this scorecard' USING ERRCODE='42501';
  END IF;
  IF target_status <> 'draft' THEN RAISE EXCEPTION 'Only draft scorecards can be changed' USING ERRCODE='22023'; END IF;
  IF _configs IS NULL OR jsonb_typeof(_configs) <> 'array' OR jsonb_array_length(_configs)=0 THEN
    RAISE EXCEPTION 'Choose at least one task' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(_configs) AS c(task_template_id uuid,config_overrides jsonb,max_daily_points numeric,display_order integer)
    LEFT JOIN public.task_templates t ON t.id=c.task_template_id AND t.is_active
    WHERE t.id IS NULL OR c.max_daily_points IS NULL OR c.max_daily_points < 0 OR c.display_order IS NULL
      OR c.display_order < 0 OR jsonb_typeof(coalesce(c.config_overrides,'{}'::jsonb)) <> 'object') THEN
    RAISE EXCEPTION 'Invalid task configuration' USING ERRCODE='22023';
  END IF;
  DELETE FROM public.league_task_configs WHERE season_id=_season_id;
  INSERT INTO public.league_task_configs(season_id,task_template_id,config_overrides,max_daily_points,display_order,is_enabled)
  SELECT _season_id,c.task_template_id,coalesce(c.config_overrides,'{}'::jsonb),c.max_daily_points,c.display_order,true
  FROM jsonb_to_recordset(_configs) AS c(task_template_id uuid,config_overrides jsonb,max_daily_points numeric,display_order integer);
END;
$$;
REVOKE ALL ON FUNCTION public.replace_draft_task_configs(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_draft_task_configs(uuid,jsonb) TO authenticated;
