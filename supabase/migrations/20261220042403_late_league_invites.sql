-- Only authenticated RPCs can write the queue. A request confers no league access.
CREATE SCHEMA zrizin_invites;
REVOKE ALL ON SCHEMA zrizin_invites FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA zrizin_invites TO authenticated;

CREATE TABLE zrizin_invites.requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (season_id, user_id)
);
CREATE INDEX requests_by_user ON zrizin_invites.requests(user_id);
CREATE INDEX requests_by_reviewer ON zrizin_invites.requests(reviewed_by);
ALTER TABLE zrizin_invites.requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON zrizin_invites.requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION zrizin_invites.join_by_code(_invite_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  league public.leagues%ROWTYPE;
  season public.seasons%ROWTYPE;
  today date;
  request_id uuid;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF nullif(btrim(_invite_code), '') IS NULL THEN RAISE EXCEPTION 'Enter an invite code'; END IF;

  -- Serialize both joins and approvals on the same league, including the last slot.
  SELECT * INTO league FROM public.leagues
  WHERE lower(invite_code) = lower(btrim(_invite_code)) LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid invite code'; END IF;
  IF league.game_format = 'solo' THEN RAISE EXCEPTION 'Solo leagues do not accept members'; END IF;
  IF public.is_league_member(actor, league.id) THEN RAISE EXCEPTION 'You are already in this league'; END IF;
  IF (SELECT count(*) FROM public.league_members WHERE league_id = league.id) >= league.max_members THEN
    RAISE EXCEPTION 'This league is full';
  END IF;

  SELECT * INTO season FROM public.seasons WHERE league_id = league.id
  ORDER BY season_number DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    today := (now() AT TIME ZONE coalesce((SELECT timezone FROM public.profiles WHERE id = league.created_by), 'America/New_York'))::date;
    IF season.status NOT IN ('active','draft') OR (season.status = 'active' AND today > season.end_date) THEN
      RAISE EXCEPTION 'This season has ended';
    END IF;
    IF season.status = 'active' AND today >= season.start_date THEN
      IF NOT EXISTS (SELECT FROM public.weeks WHERE season_id = season.id AND NOT is_locked AND today BETWEEN start_date AND end_date) THEN
        RAISE EXCEPTION 'Scoring is closed for this week';
      END IF;
      INSERT INTO zrizin_invites.requests (season_id, user_id) VALUES (season.id, actor)
      ON CONFLICT (season_id, user_id) DO NOTHING RETURNING id INTO request_id;
      IF request_id IS NOT NULL THEN
        INSERT INTO public.user_notifications(user_id, league_id, type, title, body, notify_date)
        SELECT lm.user_id, league.id, 'join_request_' || request_id, 'Join request for ' || league.name,
          'Open the League tab to review a late join request.', today
        FROM public.league_members lm WHERE lm.league_id = league.id AND lm.role IN ('owner','admin');
      ELSIF EXISTS (SELECT FROM zrizin_invites.requests WHERE season_id = season.id AND user_id = actor AND status = 'declined') THEN
        RAISE EXCEPTION 'The commissioner declined your request for this season';
      END IF;
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO public.league_members(league_id,user_id,role) VALUES (league.id,actor,'member');
  RETURN league.id;
END;
$$;

-- NULL scope shows the caller's own status, even while they have no memberships.
-- A league scope returns only its pending queue, and only to its commissioners.
CREATE FUNCTION zrizin_invites.list_requests(_league_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'league_id', l.id, 'league_name', l.name, 'status', r.status,
    'display_name', coalesce(nullif(btrim(p.display_name),''),'Player'),
    'requested_at', r.requested_at
  ) ORDER BY r.requested_at), '[]'::jsonb)
  FROM zrizin_invites.requests r
  JOIN public.seasons s ON s.id = r.season_id
  JOIN public.leagues l ON l.id = s.league_id
  LEFT JOIN public.profiles p ON p.id = r.user_id
  LEFT JOIN public.profiles owner_profile ON owner_profile.id = l.created_by
  WHERE s.status = 'active' AND auth.uid() IS NOT NULL
    AND (now() AT TIME ZONE coalesce(owner_profile.timezone,'America/New_York'))::date BETWEEN s.start_date AND s.end_date
    AND ((_league_id IS NULL AND r.user_id = auth.uid()
            AND (r.status <> 'approved' OR public.is_league_member(r.user_id, l.id)))
      OR (l.id = _league_id AND r.status = 'pending' AND public.is_league_admin(auth.uid(), l.id)));
$$;

CREATE FUNCTION zrizin_invites.review_request(_request_id uuid, _approve boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  league public.leagues%ROWTYPE;
  season public.seasons%ROWTYPE;
  req zrizin_invites.requests%ROWTYPE;
  today date;
BEGIN
  IF actor IS NULL OR _approve IS NULL THEN RAISE EXCEPTION 'A signed-in commissioner and a decision are required'; END IF;
  SELECT l.* INTO league FROM public.leagues l
  JOIN public.seasons s ON s.league_id = l.id JOIN zrizin_invites.requests r ON r.season_id = s.id
  WHERE r.id = _request_id AND public.is_league_admin(actor, l.id) FOR UPDATE OF l;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a league commissioner can review this request' USING ERRCODE = '42501'; END IF;

  SELECT * INTO req FROM zrizin_invites.requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR req.status <> 'pending' THEN RAISE EXCEPTION 'This request is no longer pending'; END IF;
  IF actor = req.user_id THEN RAISE EXCEPTION 'You cannot review your own request'; END IF;
  SELECT * INTO season FROM public.seasons WHERE id = req.season_id AND league_id = league.id FOR UPDATE;
  IF NOT FOUND OR season.status <> 'active' OR league.game_format = 'solo' THEN RAISE EXCEPTION 'This season is closed'; END IF;
  today := (now() AT TIME ZONE coalesce((SELECT timezone FROM public.profiles WHERE id = league.created_by), 'America/New_York'))::date;
  IF today NOT BETWEEN season.start_date AND season.end_date THEN RAISE EXCEPTION 'This season is closed'; END IF;

  IF _approve THEN
    IF (SELECT count(*) FROM public.league_members WHERE league_id = league.id) >= league.max_members THEN
      RAISE EXCEPTION 'This league is full';
    END IF;
    IF NOT EXISTS (SELECT FROM public.weeks WHERE season_id = season.id AND NOT is_locked AND today BETWEEN start_date AND end_date) THEN
      RAISE EXCEPTION 'Scoring is closed for this week';
    END IF;
    -- A commissioner may have left the app open over the weekly rollover.
    -- Finalize old boards with the old roster before inserting the new member.
    UPDATE public.weeks SET is_locked = true WHERE season_id = season.id AND end_date < today AND NOT is_locked;
    INSERT INTO public.league_members(league_id,user_id,role) VALUES (league.id,req.user_id,'member');
  END IF;
  UPDATE zrizin_invites.requests SET status = CASE WHEN _approve THEN 'approved' ELSE 'declined' END,
    reviewed_at = now(), reviewed_by = actor WHERE id = req.id;
  UPDATE public.user_notifications SET read_at = now()
    WHERE league_id = league.id AND type = 'join_request_' || req.id AND read_at IS NULL;
END;
$$;

-- Preserve the established UUID response for immediate joins. NULL means pending.
CREATE OR REPLACE FUNCTION public.join_league_by_code(_invite_code text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT zrizin_invites.join_by_code(_invite_code);
$$;
COMMENT ON FUNCTION public.join_league_by_code(text) IS 'Join before kickoff or request commissioner approval during an active season (NULL while pending).';
CREATE FUNCTION public.list_league_join_requests(_league_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT zrizin_invites.list_requests(_league_id);
$$;
CREATE FUNCTION public.review_league_join_request(_request_id uuid, _approve boolean)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT zrizin_invites.review_request(_request_id,_approve);
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA zrizin_invites FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA zrizin_invites TO authenticated;
REVOKE ALL ON FUNCTION public.join_league_by_code(text), public.list_league_join_requests(uuid),
  public.review_league_join_request(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_league_by_code(text), public.list_league_join_requests(uuid),
  public.review_league_join_request(uuid,boolean) TO authenticated;

-- A late arrival gets power plays only for weeks that are still open or upcoming.
CREATE OR REPLACE FUNCTION public.on_powerplay_member_joined()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.powerups (user_id,week_id,powerup_type,modifier_value,is_activated,is_used)
  SELECT NEW.user_id,w.id,'multiplier',2,false,false FROM public.weeks w
  JOIN public.seasons s ON s.id=w.season_id
  WHERE s.league_id=NEW.league_id AND s.status='active' AND w.week_number>0 AND NOT w.is_locked
  ON CONFLICT (user_id,week_id,powerup_type) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_season_matchups(_season_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_league_id UUID;
    v_game_format TEXT := 'head_to_head';
    member_ids UUID[];
    rotation UUID[];
    member_count INT := 0;
    slot_count INT := 0;
    pair_index INT;
    left_user UUID;
    right_user UUID;
    week_rec RECORD;
    can_rebuild BOOLEAN;
    local_today DATE;
BEGIN
    SELECT s.league_id, COALESCE(l.game_format, 'head_to_head'),
        (now() AT TIME ZONE COALESCE(p.timezone, 'America/New_York'))::date
    INTO v_league_id, v_game_format, local_today
    FROM public.seasons s JOIN public.leagues l ON l.id = s.league_id
    LEFT JOIN public.profiles p ON p.id = l.created_by
    WHERE s.id = _season_id;
    IF v_league_id IS NULL THEN RETURN; END IF;

    IF v_game_format IN ('leaderboard','solo') THEN
        DELETE FROM public.matchups m USING public.weeks w
        WHERE m.week_id = w.id AND w.season_id = _season_id;
        RETURN;
    END IF;

    SELECT array_agg(lm.user_id ORDER BY lm.joined_at, lm.user_id)
    INTO member_ids FROM public.league_members lm WHERE lm.league_id = v_league_id;
    member_count := COALESCE(array_length(member_ids, 1), 0);
    IF member_count > 0 THEN
      rotation := member_ids;
      IF member_count % 2 = 1 THEN rotation := array_append(rotation, NULL::UUID); END IF;
      slot_count := array_length(rotation, 1);
    END IF;

    FOR week_rec IN
      SELECT w.id, w.week_number, w.is_locked, w.start_date, w.end_date FROM public.weeks w
      WHERE w.season_id = _season_id AND w.week_number > 0 ORDER BY w.week_number
    LOOP
      -- Initial scheduling on kickoff day is allowed. An existing live pairing
      -- is final even when nobody has scored yet. Only rotate future opponents.
      can_rebuild := NOT week_rec.is_locked AND week_rec.end_date >= local_today
        AND (week_rec.start_date > local_today OR NOT EXISTS (
          SELECT 1 FROM public.matchups m WHERE m.week_id = week_rec.id
        ))
        AND NOT EXISTS (SELECT 1 FROM public.scoring_events se WHERE se.week_id=week_rec.id AND se.is_reversed=FALSE)
        AND NOT EXISTS (SELECT 1 FROM public.matchups m WHERE m.week_id=week_rec.id AND m.status='completed');
      IF can_rebuild THEN
        DELETE FROM public.matchups m WHERE m.week_id=week_rec.id;
        IF member_count >= 2 THEN
          FOR pair_index IN 1..(slot_count / 2) LOOP
            left_user := rotation[pair_index];
            right_user := rotation[slot_count-pair_index+1];
            IF left_user IS NOT NULL AND right_user IS NOT NULL THEN
              INSERT INTO public.matchups(week_id,user1_id,user2_id,user1_score,user2_score,status)
              VALUES(
                week_rec.id,left_user,right_user,
                COALESCE((SELECT ws.total_points FROM public.weekly_scores ws WHERE ws.week_id=week_rec.id AND ws.user_id=left_user),0),
                COALESCE((SELECT ws.total_points FROM public.weekly_scores ws WHERE ws.week_id=week_rec.id AND ws.user_id=right_user),0),
                'scheduled'
              );
            END IF;
          END LOOP;
        END IF;
      END IF;
      IF slot_count > 2 THEN rotation := ARRAY[rotation[1],rotation[slot_count]] || rotation[2:slot_count-1]; END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.on_powerplay_member_joined(), public.refresh_season_matchups(uuid) FROM PUBLIC, anon, authenticated;
