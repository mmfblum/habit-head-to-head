begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users(id,email,raw_user_meta_data) values
('a1111111-1111-4111-8111-111111111111','launch-owner@zrizin.local','{}'),
('a2222222-2222-4222-8222-222222222222','launch-friend@zrizin.local','{}');

set local role authenticated;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
select lives_ok($$ select public.create_league('Launch Regression',null,'head_to_head') $$,'Owner creates competition');
reset role;
select set_config('test.launch_league',(select id::text from public.leagues where name='Launch Regression'),true);
select set_config('test.launch_invite',(select invite_code from public.leagues where id=current_setting('test.launch_league')::uuid),true);
insert into public.seasons(league_id,name,season_number,status,start_date,end_date,weeks_count)
values(current_setting('test.launch_league')::uuid,'Launch season',1,'draft',current_date,current_date+55,8);
select set_config('test.launch_season',(select id::text from public.seasons where league_id=current_setting('test.launch_league')::uuid),true);
select set_config('test.launch_config',(select jsonb_build_array(jsonb_build_object('task_template_id',id,'max_daily_points',10,'display_order',0))::text from public.task_templates where is_active order by id limit 1),true);

set local role authenticated;
select lives_ok($$ select public.replace_draft_task_configs(current_setting('test.launch_season')::uuid,current_setting('test.launch_config')::jsonb) $$,'Owner atomically saves tasks');
select throws_ok($$ select public.replace_draft_task_configs(current_setting('test.launch_season')::uuid,'[]'::jsonb) $$,'22023','Choose at least one task','Invalid replacement is rejected');
select is((select count(*)::int from public.league_task_configs where season_id=current_setting('test.launch_season')::uuid),1,'Existing scorecard survives invalid replacement');

set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
select is((select count(*)::int from public.leagues where id=current_setting('test.launch_league')::uuid),0,'Outsider cannot discover invite codes');
select throws_ok($$ select public.replace_draft_task_configs(current_setting('test.launch_season')::uuid,current_setting('test.launch_config')::jsonb) $$,'42501','Not authorized to edit this scorecard','Outsider cannot change scorecard');
select lives_ok($$ select public.join_league_by_code(current_setting('test.launch_invite')) $$,'Friend can still join by invitation');
select is((select count(*)::int from public.leagues where id=current_setting('test.launch_league')::uuid),1,'Joined member can see league');
reset role;
select ok(not has_function_privilege('authenticated','public.generate_task_instances_for_user(uuid,uuid)','EXECUTE'),'Internal task generation is not directly callable');
set local role authenticated;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
select throws_ok($setup$ select public.create_league_with_scorecard('Invalid setup',null,'solo',8,'[]'::jsonb) $setup$,'22023','Choose at least three scoring tasks','Invalid league setup fails before creating records');
select is((select count(*)::int from public.leagues where name='Invalid setup'),0,'Invalid setup leaves no orphan league');
select lives_ok($setup$ select public.create_league_with_scorecard('Atomic setup',null,'solo',8,
  (select jsonb_agg(jsonb_build_object('task_template_id',id,'max_daily_points',10,'display_order',ord)) from
    (select id,row_number() over(order by id)-1 as ord from public.task_templates where is_active limit 3) t)) $setup$,'Complete league setup succeeds');
reset role;
select * from finish();
rollback;
