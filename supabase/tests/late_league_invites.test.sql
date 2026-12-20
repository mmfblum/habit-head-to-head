BEGIN;
-- Run as rolled-back fixtures, also usable in plain PostgreSQL without pgTAP.
SELECT '1..3';
INSERT INTO auth.users (id,email,raw_user_meta_data)
SELECT ('7b800000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
       'late-invite-'||n||'@zrizin.local', jsonb_build_object('display_name','Test '||n)
FROM generate_series(1,6) n;
UPDATE public.profiles SET timezone='America/New_York' WHERE id='7b800000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000001';
DO $$
DECLARE fmt text; lid uuid;
BEGIN
  FOREACH fmt IN ARRAY ARRAY['leaderboard','head_to_head'] LOOP
    lid := public.create_league('Test '||fmt,null,fmt);
    PERFORM set_config('fixture.'||fmt,lid::text,true);
    PERFORM set_config('fixture.'||fmt||'_code',(SELECT invite_code FROM public.leagues WHERE id=lid),true);
  END LOOP;
END $$;
RESET ROLE;
INSERT INTO public.seasons (league_id,name,season_number,status,start_date,end_date,weeks_count)
SELECT id,'Test',1,'draft',d,d+20,3 FROM public.leagues,
  (SELECT (now() AT TIME ZONE 'America/New_York')::date-9 d) t
WHERE id IN (current_setting('fixture.leaderboard')::uuid,current_setting('fixture.head_to_head')::uuid);
INSERT INTO public.league_task_configs (season_id, task_template_id, config_overrides, max_daily_points, display_order)
SELECT s.id, t.id, jsonb_build_object('custom_name','Test goal '||n,'scoring_mode','binary','binary_points',3),3,n
FROM public.seasons s CROSS JOIN generate_series(1,3) n JOIN public.task_templates t ON t.name='Custom Challenge — Checkoff'
WHERE s.league_id IN (current_setting('fixture.leaderboard')::uuid,current_setting('fixture.head_to_head')::uuid);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000002';
DO $$
BEGIN
  ASSERT public.join_league_by_code(' '||upper(current_setting('fixture.leaderboard_code'))||' ') = current_setting('fixture.leaderboard')::uuid;
  ASSERT public.join_league_by_code(current_setting('fixture.head_to_head_code')) = current_setting('fixture.head_to_head')::uuid;
  ASSERT NOT has_table_privilege('authenticated','zrizin_invites.requests','SELECT');
  ASSERT NOT has_function_privilege('anon','public.review_league_join_request(uuid,boolean)','EXECUTE');
  BEGIN
    PERFORM public.join_league_by_code('bad-invite');
    RAISE EXCEPTION 'Bad code accepted';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'Invalid invite code'; END;
END $$;
RESET ROLE;
UPDATE public.seasons SET status='active' WHERE league_id IN (current_setting('fixture.leaderboard')::uuid,current_setting('fixture.head_to_head')::uuid);
DO $$
BEGIN
  PERFORM set_config('fixture.match',(SELECT m.id::text FROM public.matchups m JOIN public.weeks w ON w.id=m.week_id
    JOIN public.seasons s ON s.id=w.season_id WHERE s.league_id=current_setting('fixture.head_to_head')::uuid AND w.week_number=2),true);
  ASSERT current_setting('fixture.match')<>'';
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000003';
DO $$
DECLARE lid uuid := current_setting('fixture.leaderboard')::uuid;
BEGIN
  ASSERT public.join_league_by_code(current_setting('fixture.leaderboard_code')) IS NULL;
  ASSERT public.join_league_by_code(current_setting('fixture.leaderboard_code')) IS NULL;
  ASSERT jsonb_array_length(public.list_league_join_requests())=1;
  ASSERT public.list_league_join_requests()->0->>'status'='pending';
  ASSERT public.list_league_join_requests(lid)='[]'::jsonb;
  ASSERT NOT EXISTS (SELECT FROM public.leagues WHERE id=lid);
  ASSERT NOT public.is_league_member(auth.uid(),lid);
  PERFORM set_config('fixture.request',public.list_league_join_requests()->0->>'id',true);
  BEGIN
    PERFORM public.review_league_join_request(current_setting('fixture.request')::uuid,true);
    RAISE EXCEPTION 'Applicant approved self';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT public.join_league_by_code(current_setting('fixture.head_to_head_code')) IS NULL;
END $$;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000002';
DO $$
BEGIN
  ASSERT public.list_league_join_requests(current_setting('fixture.leaderboard')::uuid)='[]'::jsonb;
  BEGIN
    PERFORM public.review_league_join_request(current_setting('fixture.request')::uuid,true);
    RAISE EXCEPTION 'Player reviewed someone else';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'ok 1 - Direct joins, duplicate requests, visibility and authorization';
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000001';
DO $$
DECLARE lid uuid := current_setting('fixture.leaderboard')::uuid;
BEGIN
  ASSERT jsonb_array_length(public.list_league_join_requests(lid))=1;
  ASSERT (SELECT count(*) FROM public.user_notifications WHERE league_id=lid AND type LIKE 'join_request_%')=1;
  PERFORM public.review_league_join_request(current_setting('fixture.request')::uuid,true);
  ASSERT public.list_league_join_requests(lid)='[]'::jsonb;
  BEGIN
    PERFORM public.review_league_join_request(current_setting('fixture.request')::uuid,true);
    RAISE EXCEPTION 'Approved twice';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='This request is no longer pending'; END;
  PERFORM public.review_league_join_request((public.list_league_join_requests(current_setting('fixture.head_to_head')::uuid)->0->>'id')::uuid,true);
  ASSERT EXISTS (SELECT FROM public.matchups WHERE id=current_setting('fixture.match')::uuid);
END $$;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000003';
DO $$
DECLARE
  lid uuid := current_setting('fixture.leaderboard')::uuid;
  sid uuid := (SELECT id FROM public.seasons WHERE league_id=lid);
  task uuid := (SELECT id FROM public.task_instances WHERE season_id=sid LIMIT 1);
  today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  ASSERT public.is_league_member(auth.uid(),lid) AND NOT public.is_league_admin(auth.uid(),lid);
  ASSERT NOT EXISTS (SELECT FROM public.leaderboard_week_results WHERE season_id=sid AND user_id=auth.uid());
  ASSERT (SELECT count(*) FROM public.powerups p JOIN public.weeks w ON w.id=p.week_id WHERE w.season_id=sid AND p.user_id=auth.uid())=2;
  ASSERT EXISTS (SELECT FROM public.season_standings WHERE season_id=sid AND user_id=auth.uid());
  ASSERT (SELECT count(*) FROM public.task_instances WHERE season_id=sid)=3;
  INSERT INTO public.daily_checkins(user_id,task_instance_id,checkin_date,boolean_value) VALUES(auth.uid(),task,today,true),(auth.uid(),task,today-1,true);
  ASSERT (SELECT sum(total_points) FROM public.weekly_scores ws JOIN public.weeks w ON w.id=ws.week_id WHERE w.season_id=sid AND ws.user_id=auth.uid())=6;
  BEGIN
    INSERT INTO public.daily_checkins(user_id,task_instance_id,checkin_date,boolean_value) VALUES(auth.uid(),task,today-7,true);
    RAISE EXCEPTION 'Closed week accepted';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE '%live scoring window%'; END;
  BEGIN
    PERFORM public.join_league_by_code(current_setting('fixture.leaderboard_code'));
    RAISE EXCEPTION 'Duplicate member admitted';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='You are already in this league'; END;
END $$;
SELECT 'ok 2 - Approved users can score the open week, live opponents and prior results are preserved';
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000004';
DO $$ BEGIN ASSERT public.join_league_by_code(current_setting('fixture.leaderboard_code')) IS NULL; END $$;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000001';
DO $$ BEGIN PERFORM public.review_league_join_request((public.list_league_join_requests(current_setting('fixture.leaderboard')::uuid)->0->>'id')::uuid,false); END $$;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000004';
DO $$
BEGIN
  ASSERT public.list_league_join_requests()->0->>'status'='declined';
  ASSERT NOT public.is_league_member(auth.uid(),current_setting('fixture.leaderboard')::uuid);
  BEGIN
    PERFORM public.join_league_by_code(current_setting('fixture.leaderboard_code'));
    RAISE EXCEPTION 'Repeated declined request';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE '%declined%'; END;
END $$;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000005';
DO $$ BEGIN ASSERT public.join_league_by_code(current_setting('fixture.leaderboard_code')) IS NULL; END $$;
RESET ROLE;
UPDATE public.leagues SET max_members=3 WHERE id=current_setting('fixture.leaderboard')::uuid;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='7b800000-0000-4000-8000-000000000001';
DO $$
BEGIN
  BEGIN
    PERFORM public.review_league_join_request((public.list_league_join_requests(current_setting('fixture.leaderboard')::uuid)->0->>'id')::uuid,true);
    RAISE EXCEPTION 'Over capacity';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='This league is full'; END;
END $$;
SELECT 'ok 3 - Decline and capacity checks';
ROLLBACK;
