-- Atomically create the league, owner membership, first draft season and
-- starter scorecard. All changes roll back if any setup step fails.
CREATE OR REPLACE FUNCTION public.create_league_with_scorecard(
  _name text, _description text, _game_format text, _weeks_count integer, _configs jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_league_id uuid; v_season_id uuid; today date; result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  IF _weeks_count IS NULL OR _weeks_count NOT BETWEEN 1 AND 52 THEN
    RAISE EXCEPTION 'Choose a season between 1 and 52 weeks' USING ERRCODE='22023';
  END IF;
  IF _configs IS NULL OR jsonb_typeof(_configs)<>'array' OR jsonb_array_length(_configs)<3 THEN
    RAISE EXCEPTION 'Choose at least three scoring tasks' USING ERRCODE='22023';
  END IF;
  v_league_id:=public.create_league(_name,_description,_game_format);
  SELECT (now() AT TIME ZONE coalesce(p.timezone,'America/New_York'))::date INTO today
  FROM public.profiles p WHERE p.id=auth.uid();
  today:=coalesce(today,(now() AT TIME ZONE 'America/New_York')::date);
  INSERT INTO public.seasons(league_id,name,season_number,status,start_date,end_date,weeks_count)
  VALUES(v_league_id,'Season 1',1,'draft',today,today+_weeks_count*7-1,_weeks_count)
  RETURNING id INTO v_season_id;
  PERFORM public.replace_draft_task_configs(v_season_id,_configs);
  SELECT jsonb_build_object('league',to_jsonb(l),'season',to_jsonb(s)) INTO result
  FROM public.leagues l JOIN public.seasons s ON s.id=v_season_id WHERE l.id=v_league_id;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.create_league_with_scorecard(text,text,text,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_league_with_scorecard(text,text,text,integer,jsonb) TO authenticated;
