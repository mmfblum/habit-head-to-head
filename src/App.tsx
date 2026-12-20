import { useEffect } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { BottomNav } from "./components/BottomNav";
import { CreateLeagueWizard } from './components/league/CreateLeagueWizard';
import { JoinLeagueDialog } from "./components/league/JoinLeagueDialog";
import { LoadError } from "./components/LoadError";
import { NativePushPrompt } from "./components/NativePushPrompt";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import Tasks from "./pages/Tasks";
import League from "./pages/League";
import Matchup from "./pages/Matchup";
import Profile from "./pages/Profile";
import Feed from "./pages/Feed";
import Notifications from "./pages/Notifications";
import Auth from "./pages/Auth";
import Onboarding from "./pages/Onboarding";
import NotFound from "./pages/NotFound";
import CheckinDemo from "./pages/CheckinDemo";
import Accountability from "./pages/Accountability";
import { useUserLeagues } from "./hooks/useLeagues";
import { useUserPrimaryLeague } from "./hooks/useLeagueDetails";

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/auth${location.search}`} replace />;
  }

  return <>{children}</>;
}

function AuthRoute() {
  const { user, loading, isRecovering } = useAuth();
  const location = useLocation();
  if (loading) return <div className="min-h-screen grid place-items-center text-muted-foreground" role="status">Checking your session…</div>;
  if (!user || isRecovering || new URLSearchParams(location.search).get('mode') === 'reset') return <Auth />;
  return <Navigate to={location.search ? `/${location.search}` : '/'} replace />;
}

// Opening the same invite again should take members to that league, even
// if they had another league selected when they followed the link.
function OpenJoinedLeague({ leagueId }: { leagueId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user) return;
    localStorage.setItem('zrizin:selected-league:' + user.id, leagueId);
    queryClient.setQueryData(['selected-league', user.id], leagueId);
    void queryClient.invalidateQueries({ queryKey: ['user-league-memberships'] });
    navigate('/league', { replace: true });
  }, [leagueId, navigate, user]);
  return <div role="status">Opening league…</div>;
}

function LeagueGate({ children }: { children: React.ReactNode }) {
  const { data: leagues, isLoading, isError, refetch } = useUserLeagues();
  const location = useLocation();
  const navigate = useNavigate();
  const inviteCode = new URLSearchParams(location.search).get('join')?.trim() || '';

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Couldn't load your leagues</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-md"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!leagues || leagues.length === 0) {
    return <Onboarding />;
  }

  const joined = inviteCode && leagues.find(membership =>
    membership.leagues?.invite_code?.toUpperCase() === inviteCode.toUpperCase()
  );
  if (joined) return <OpenJoinedLeague leagueId={joined.league_id} />;

  return <>{children}{inviteCode && <JoinLeagueDialog open initialCode={inviteCode} onOpenChange={(open) => { if (!open) { const params = new URLSearchParams(location.search); params.delete('join'); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true }); } }} />}</>;
}

function HeadToHeadOnly({ children }: { children: React.ReactNode }) {
  const { data: league, isLoading, error, refetch } = useUserPrimaryLeague();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (error) return <div className="p-4"><LoadError label="your league" onRetry={() => { void refetch(); }} /></div>;
  if (league?.game_format && league.game_format !== 'head_to_head') {
    return <Navigate to="/league" replace />;
  }

  return <>{children}</>;
}

function CreateLeagueRoute() {
  const navigate = useNavigate();
  return <CreateLeagueWizard onClose={() => navigate('/', { replace: true })} />;
}

function AppRoutes() {
  const { user, loading, isRecovering } = useAuth();
  const location = useLocation();
  if (!loading && isRecovering && location.pathname !== '/auth') return <Navigate to="/auth?mode=reset" replace />;
  const isPublicAccountability = location.pathname.startsWith('/accountability/');

  return (
    <div className="min-h-screen bg-background">
      <Routes>
        <Route path="/auth" element={<AuthRoute />} />
        <Route path="/create-league" element={<ProtectedRoute><CreateLeagueRoute /></ProtectedRoute>} />
        <Route path="/accountability/:token" element={<Accountability />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <LeagueGate>
                <Index />
              </LeagueGate>
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard" element={<ProtectedRoute><LeagueGate><Dashboard /></LeagueGate></ProtectedRoute>} />
        <Route
          path="/tasks"
          element={
            <ProtectedRoute>
              <LeagueGate>
                <Tasks />
              </LeagueGate>
            </ProtectedRoute>
          }
        />
        <Route
          path="/league"
          element={
            <ProtectedRoute>
              <LeagueGate>
                <League />
              </LeagueGate>
            </ProtectedRoute>
          }
        />
        <Route
          path="/matchup"
          element={
            <ProtectedRoute>
              <LeagueGate>
                <HeadToHeadOnly>
                  <Matchup />
                </HeadToHeadOnly>
              </LeagueGate>
            </ProtectedRoute>
          }
        />
        <Route
          path="/feed"
          element={
            <ProtectedRoute>
              <LeagueGate>
                <Feed />
              </LeagueGate>
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <Notifications />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkin-demo"
          element={
            <ProtectedRoute>
              <CheckinDemo />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
      {user && location.pathname !== '/auth' && location.pathname !== '/create-league' && !isPublicAccountability && <NativePushPrompt />}
      {user && location.pathname !== '/auth' && location.pathname !== '/create-league' && !isPublicAccountability && <BottomNav />}
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
