import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import type { UserLeagueMembership } from '@/hooks/useLeagueDetails';
import { supabase } from '@/integrations/supabase/client';

interface JoinRequest {
  id: string;
  league_id: string;
  league_name: string;
  display_name: string;
  requested_at: string;
  status: 'pending' | 'approved' | 'declined';
}

function useJoinRequests(leagueId: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['join-requests', user?.id, leagueId],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_league_join_requests', { _league_id: leagueId });
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as JoinRequest[];
    },
    refetchInterval: query => leagueId ? 15_000 :
      query.state.data?.some(item => item.status === 'pending') ? 8_000 : false,
    refetchOnWindowFocus: 'always',
  });
}

export function MyJoinRequests({ memberships = [] }: { memberships?: UserLeagueMembership[] }) {
  const { data = [], error, refetch, isFetching } = useJoinRequests(null);
  const { user } = useAuth();
  const client = useQueryClient();
  // When a request is approved, refresh both caches used by the onboarding
  // gate and league switcher, including for players with another league open.
  const approved = data.find(item => item.status === 'approved' &&
    !memberships.some(member => member.league_id === item.league_id));
  useEffect(() => {
    if (!approved || !user) return;
    localStorage.setItem('zrizin:selected-league:' + user.id, approved.league_id);
    client.setQueryData(['selected-league', user.id], approved.league_id);
    void client.invalidateQueries({ queryKey: ['user-league-memberships', user.id] });
    void client.invalidateQueries({ queryKey: ['user-leagues', user.id] });
  }, [approved, user, client]);

  if (error) return <Button variant="outline" onClick={() => refetch()}>Retry loading join requests</Button>;
  const visible = data.filter(item => item.status !== 'approved');
  if (!visible.length) return null;
  return (
    <section className="arena-panel p-4 space-y-3" aria-label="Your join requests" aria-live="polite">
      {visible.map(item => (
        <div key={item.id} className="flex items-start gap-3">
          <Clock className="w-5 h-5 text-secondary shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold break-words">{item.league_name}</p>
            <p className="text-sm text-muted-foreground">
              {item.status === 'pending' ? 'Waiting for commissioner approval. This screen updates automatically.' :
                'The commissioner declined your request for this season.'}
            </p>
          </div>
        </div>
      ))}
      {visible.some(item => item.status === 'pending') && (
        <Button variant="outline" size="sm" disabled={isFetching} onClick={() => refetch()}>Check status</Button>
      )}
    </section>
  );
}

export function CommissionerRequests({ leagueId, full, headToHead }: {
  leagueId: string; full: boolean; headToHead: boolean;
}) {
  const { data = [], error, refetch } = useJoinRequests(leagueId);
  const client = useQueryClient();
  const review = useMutation({
    mutationFn: async ({ item, approve }: { item: JoinRequest; approve: boolean }) => {
      const { error } = await supabase.rpc('review_league_join_request', { _request_id: item.id, _approve: approve });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, { item, approve }) => {
      toast.success(approve ? item.display_name + ' joined the league' : 'Request declined');
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: async () => {
      await Promise.all([
        refetch(),
        client.invalidateQueries({ queryKey: ['league-details', leagueId] }),
        client.invalidateQueries({ queryKey: ['week-matchups'] }),
        client.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });
  if (error) return <Button variant="outline" onClick={() => refetch()}>Retry loading late join requests</Button>;
  if (!data.length) return null;
  return (
    <section className="arena-panel p-4 space-y-3" aria-label="Late join requests">
      <h3 className="font-display font-bold flex items-center gap-2">
        <UserPlus className="w-5 h-5 text-primary" /> Join requests ({data.length})
      </h3>
      <p className="text-sm text-muted-foreground">
        {full ? 'Your league is full.' : 'Approved players can log goals for the open week.'}
        {!full && headToHead && ' They have a bye this week. Future matchups will update.'}
      </p>
      {data.map(item => (
        <div key={item.id} className="flex flex-wrap gap-2 items-center justify-between border-t border-border pt-3">
          <span className="text-sm font-medium min-w-0 break-words">{item.display_name}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={review.isPending}
              onClick={() => review.mutate({ item, approve: false })}>Decline</Button>
            <Button size="sm" disabled={review.isPending || full}
              onClick={() => review.mutate({ item, approve: true })}>Approve</Button>
          </div>
        </div>
      ))}
    </section>
  );
}
