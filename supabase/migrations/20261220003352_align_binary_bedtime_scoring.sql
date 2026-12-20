CREATE OR REPLACE FUNCTION public.calculate_checkin_score(_checkin public.daily_checkins, _task_instance public.task_instances)
 RETURNS TABLE(points_before_cap numeric, points_awarded numeric, rule_applied text, derived_values jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO pg_catalog, public
AS $function$
DECLARE
  config JSONB := COALESCE(_task_instance.config, '{}'::JSONB);
  scoring_type TEXT := _task_instance.scoring_type::TEXT;
  input_type TEXT := _task_instance.input_type::TEXT;
  scoring_mode TEXT;
  raw_value NUMERIC := 0;
  target_value NUMERIC;
  binary_points NUMERIC;
  success BOOLEAN := FALSE;
  result_before NUMERIC := 0;
  result_points NUMERIC := 0;
  result_rule TEXT;
  result_derived JSONB := '{}'::JSONB;
BEGIN
  scoring_mode := COALESCE(config->>'scoring_mode', 'detailed');

  CASE input_type
    WHEN 'binary' THEN raw_value := CASE WHEN _checkin.boolean_value THEN 1 ELSE 0 END;
    WHEN 'numeric' THEN raw_value := COALESCE(_checkin.numeric_value, 0);
    WHEN 'time' THEN
      IF _checkin.time_value IS NOT NULL THEN
        raw_value := EXTRACT(HOUR FROM _checkin.time_value::TIME) * 60 + EXTRACT(MINUTE FROM _checkin.time_value::TIME);
      END IF;
    WHEN 'duration' THEN raw_value := COALESCE(_checkin.duration_minutes, 0);
    ELSE raw_value := 0;
  END CASE;

  IF scoring_mode = 'binary' THEN
    binary_points := COALESCE((config->>'binary_points')::NUMERIC, (config->>'points')::NUMERIC, 3);
    CASE input_type
      WHEN 'binary' THEN success := COALESCE(_checkin.boolean_value, FALSE);
      WHEN 'time' THEN
        IF _checkin.time_value IS NULL THEN
          success := FALSE;
        ELSIF scoring_type = 'time_after' THEN
          success := _checkin.time_value::TIME >= COALESCE((config->>'target_time')::TIME, '06:00'::TIME);
        ELSE
          -- 00:05 belongs after an evening deadline, just as in detailed mode.
          success := public.time_meets_before_target(
            _checkin.time_value::time, COALESCE((config->>'target_time')::time, '23:59'::time)
          );
        END IF;
      ELSE
        IF config ? 'daily_limit_minutes' THEN
          target_value := (config->>'daily_limit_minutes')::NUMERIC;
          success := raw_value <= target_value;
        ELSE
          target_value := COALESCE((config->>'target')::NUMERIC, (config->>'threshold')::NUMERIC, 1);
          success := raw_value >= target_value;
        END IF;
    END CASE;

    result_points := CASE WHEN success THEN binary_points ELSE 0 END;
    result_before := result_points;
    result_rule := 'binary_mode: success=' || success::TEXT;
    result_derived := jsonb_build_object(
      'scoring_mode', 'binary',
      'raw_value', raw_value,
      'target', target_value,
      'binary_points', binary_points
    );
    RETURN QUERY SELECT result_before, result_points, result_rule, result_derived;
    RETURN;
  END IF;

  CASE scoring_type
    WHEN 'binary_yesno' THEN result_points := public.calc_score_binary_yesno(_checkin.boolean_value, config);
    WHEN 'linear_per_unit' THEN
      SELECT l.points_before_cap, l.points_awarded
      INTO result_before, result_points
      FROM public.calc_score_linear_per_unit(raw_value, config) l;
    WHEN 'threshold' THEN result_points := public.calc_score_threshold(raw_value, config);
    WHEN 'time_before' THEN result_points := public.calc_score_time_before(_checkin.time_value::TIME, config);
    WHEN 'time_after' THEN result_points := public.calc_score_time_after(_checkin.time_value::TIME, config);
    WHEN 'tiered' THEN result_points := public.calc_score_tiered(raw_value, config);
    WHEN 'diminishing' THEN result_points := public.calc_score_diminishing(raw_value, config);
    ELSE result_points := 0;
  END CASE;

  IF scoring_type <> 'linear_per_unit' THEN result_before := result_points; END IF;
  result_rule := scoring_type;
  result_derived := jsonb_build_object('scoring_mode', 'detailed', 'raw_value', raw_value);
  RETURN QUERY SELECT result_before, result_points, result_rule, result_derived;
END;
$function$;
