import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { toast } from 'sonner';

export function useDeleteLeague() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (leagueId: string) => {
      if (!user) throw new Error('Must be logged in');

      const { error } = await supabase.rpc('delete_league' as never, { _league_id: leagueId } as never);
      if (error) throw error;

      return { success: true };
    },
    onSuccess: () => {
      toast.success('League deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['user-leagues'] });
      queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['league-details'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete league');
    },
  });
}

export function useLeaveLeague() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (leagueId: string) => {
      if (!user) throw new Error('Must be logged in');

      const { error } = await supabase.rpc(
        'leave_league' as never,
        { _league_id: leagueId } as never
      );

      if (error) throw error;
      return { success: true };
    },
    onSuccess: () => {
      toast.success('Left league successfully');
      queryClient.invalidateQueries({ queryKey: ['user-leagues'] });
      queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['league-details'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to leave league');
    },
  });
}
