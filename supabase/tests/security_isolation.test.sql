begin;
create extension if not exists pgtap with schema extensions;
select plan(8);
insert into auth.users(id,email,raw_user_meta_data) values
('ba111111-1111-4111-8111-111111111111','security-a@zrizin.local','{}'),
('ba222222-2222-4222-8222-222222222222','security-b@zrizin.local','{}'),
('ba333333-3333-4333-8333-333333333333','security-c@zrizin.local','{}');
set local role authenticated;
set local request.jwt.claim.sub='ba111111-1111-4111-8111-111111111111';
select is((select count(*)::int from public.profiles where id in ('ba111111-1111-4111-8111-111111111111','ba222222-2222-4222-8222-222222222222','ba333333-3333-4333-8333-333333333333')),1,'Unrelated profiles are private');
select ok(not has_table_privilege('authenticated','public.league_events','INSERT'),'Browser cannot fabricate activity');
select ok(not has_table_privilege('authenticated','public.scoring_events','UPDATE'),'Browser cannot rewrite scoring history');
select ok(not has_table_privilege('authenticated','public.weekly_scores','INSERT'),'Browser cannot insert scores');
select lives_ok($test$ select public.create_league('Security fixture',null,'head_to_head') $test$,'Authorized RPC creates league');
reset role;
select set_config('test.security_invite',(select invite_code from public.leagues where name='Security fixture' and created_by='ba111111-1111-4111-8111-111111111111'),true);
set local role authenticated;
set local request.jwt.claim.sub='ba222222-2222-4222-8222-222222222222';
select lives_ok($test$ select public.join_league_by_code(current_setting('test.security_invite')) $test$,'Invitation still works');
select is((select count(*)::int from public.profiles where id='ba111111-1111-4111-8111-111111111111'),1,'League teammate profile is accessible');
select is((select count(*)::int from public.profiles where id='ba333333-3333-4333-8333-333333333333'),0,'Unrelated profile remains hidden after joining');
reset role;
select * from finish();
rollback;
