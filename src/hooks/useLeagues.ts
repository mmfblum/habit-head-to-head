import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { getLocalISODate } from '@/lib/date';
import type { Tables } from '@/integrations/supabase/types';

export type League = Tables<'leagues'>;
export type LeagueMember = Tables<'league_members'>;
export type Season = Tables<'seasons'>;
export type LeagueGameFormat = 'head_to_head' | 'leaderboard' | 'solo';

export function useUserLeagues() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['user-leagues', user?.id],
    queryFn: async () => {
      if (!user) return [];

      const { data, error } = await supabase
        .from('league_members')
        .select(`
          *,
          leagues (*)
        `)
        .eq('user_id', user.id);

      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
}

export function useCreateLeague() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      name,
      description,
      gameFormat = 'head_to_head',
    }: {
      name: string;
      description?: string;
      gameFormat?: LeagueGameFormat;
    }) => {
      if (!user) throw new Error('Must be logged in');

      const { data: leagueId, error: createError } = await supabase.rpc(
        'create_league' as never,
        {
          _name: name,
          _description: description ?? null,
          _game_format: gameFormat,
        } as never
      );

      if (createError) throw createError;
      if (!leagueId) throw new Error('League creation did not return a league ID');

      const { data: league, error: fetchError } = await supabase
        .from('leagues')
        .select('*')
        .eq('id', leagueId as unknown as string)
        .single();

      if (fetchError) throw fetchError;
      return league as typeof league & { game_format: LeagueGameFormat };
    },
    onSuccess: async (league) => {
      if (user?.id) {
        localStorage.setItem(`zrizin:selected-league:${user.id}`, league.id);
        queryClient.setQueryData(['selected-league', user.id], league.id);
      }
      await queryClient.invalidateQueries({ queryKey: ['user-leagues'], exact: false });
      await queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] });
      await queryClient.invalidateQueries({ queryKey: ['league-details'] });
      await queryClient.refetchQueries({ queryKey: ['user-leagues'] });
    },
  });
}

export function useCreateLeagueSetup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, description, gameFormat, weeksCount, taskConfigs }: {
      name: string; description?: string; gameFormat: LeagueGameFormat; weeksCount: number;
      taskConfigs: Array<{ task_template_id: string; display_order: number;
        config_overrides?: Record<string, string | number | boolean | null>;
        max_daily_points?: number }>;
    }) => {
      if (!user) throw new Error('Must be logged in');
      const { data, error } = await supabase.rpc('create_league_with_scorecard' as never, {
        _name: name.trim(), _description: description?.trim() || null,
        _game_format: gameFormat, _weeks_count: weeksCount,
        _configs: taskConfigs.map(c => ({ ...c, max_daily_points: c.max_daily_points ?? 100 })),
      } as never);
      if (error) throw error;
      return data as unknown as { league: League; season: Season };
    },
    onSuccess: async ({ league }) => {
      if (user?.id) {
        localStorage.setItem(`zrizin:selected-league:${user.id}`, league.id);
        queryClient.setQueryData(['selected-league', user.id], league.id);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['user-leagues'] }),
        queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] }),
        queryClient.invalidateQueries({ queryKey: ['league-details'] }),
      ]);
    },
  });
}

export function useCreateSeason() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      leagueId,
      name,
      weeksCount,
      startDate,
    }: {
      leagueId: string;
      name: string;
      weeksCount: number;
      startDate: Date;
    }) => {
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + weeksCount * 7);

      const { data: existingSeasons, error: seasonsError } = await supabase
        .from('seasons')
        .select('season_number')
        .eq('league_id', leagueId)
        .order('season_number', { ascending: false })
        .limit(1);

      if (seasonsError) throw seasonsError;
      const seasonNumber = (existingSeasons?.[0]?.season_number ?? 0) + 1;

      const { data: season, error } = await supabase
        .from('seasons')
        .insert({
          league_id: leagueId,
          name,
          season_number: seasonNumber,
          weeks_count: weeksCount,
          start_date: getLocalISODate(startDate),
          end_date: getLocalISODate(endDate),
          status: 'draft',
        })
        .select()
        .single();

      if (error) throw error;
      return season;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-leagues'] });
    },
  });
}

export function useConfigureSeasonTasks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      seasonId,
      taskConfigs,
    }: {
      seasonId: string;
      taskConfigs: Array<{
        task_template_id: string;
        config_overrides?: Record<string, string | number | boolean | null>;
        max_daily_points?: number;
        display_order: number;
      }>;
    }) => {
      const configs = taskConfigs.map(config => ({
        task_template_id: config.task_template_id,
        config_overrides: config.config_overrides || {},
        max_daily_points: config.max_daily_points ?? 100,
        display_order: config.display_order,
      }));
      const { error } = await supabase.rpc('replace_draft_task_configs' as never, {
        _season_id: seasonId,
        _configs: configs,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['league-task-configs'] });
      queryClient.invalidateQueries({ queryKey: ['league-details'] });
    },
  });
}

export function useJoinLeague() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (inviteCode: string) => {
      if (!user) throw new Error('Must be logged in');

      const { data: leagueId, error } = await supabase.rpc(
        'join_league_by_code',
        { _invite_code: inviteCode.trim() }
      );

      if (error) throw new Error(error.message);
      // A pending player has no access to the league until approved.
      if (leagueId === null) return null;

      const { data: league, error: leagueError } = await supabase
        .from('leagues')
        .select('*')
        .eq('id', leagueId)
        .single();
      if (leagueError) throw new Error(leagueError.message);
      return league;
    },
    onSuccess: async (league) => {
      if (!league) {
        await queryClient.invalidateQueries({ queryKey: ['join-requests', user?.id, null] });
        return;
      }
      if (user?.id) {
        localStorage.setItem(`zrizin:selected-league:${user.id}`, league.id);
        queryClient.setQueryData(['selected-league', user.id], league.id);
      }
      await queryClient.invalidateQueries({ queryKey: ['user-leagues'], exact: false });
      await queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] });
      await queryClient.invalidateQueries({ queryKey: ['league-details'] });
      await queryClient.refetchQueries({ queryKey: ['user-leagues'] });
    },
  });
}
