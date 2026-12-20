begin;
create extension if not exists pgtap with schema extensions;
select plan(6);
select is(
  (select points_awarded from public.calculate_checkin_score(
     jsonb_populate_record(null::public.daily_checkins, jsonb_build_object('time_value', actual)),
     jsonb_populate_record(null::public.task_instances, jsonb_build_object(
       'input_type','time','scoring_type','time_before',
       'config',jsonb_build_object('scoring_mode','binary','target_time',target,'binary_points',3))))),
  expected::numeric,
  actual || ' against ' || target
)
from (values ('23:00','23:00',3), ('23:01','23:00',0), ('00:01','23:00',0),
             ('06:45','06:45',3), ('06:46','06:45',0), ('05:55','06:45',3)) cases(actual,target,expected);
select * from finish();
rollback;
