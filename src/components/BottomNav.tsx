import { Home, Target, Trophy, Swords, MessageSquare } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUserPrimaryLeague } from '@/hooks/useLeagueDetails';

const baseNavItems = [
  { icon: Target, label: 'Today', path: '/tasks' },
  { icon: Home, label: 'Overview', path: '/dashboard' },
  { icon: Swords, label: 'Matchup', path: '/matchup', headToHeadOnly: true },
  { icon: Trophy, label: 'League', path: '/league' },
  { icon: MessageSquare, label: 'Feed', path: '/feed' },
];

export function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: league } = useUserPrimaryLeague(true);
  const isHeadToHead = league?.game_format === 'head_to_head';
  const isSolo = league?.game_format === 'solo';
  const navItems = baseNavItems.filter((item) => !item.headToHeadOnly || isHeadToHead);

  if (!league) return null;

  return (
    <nav aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 z-50 arena-nav backdrop-blur-lg safe-bottom">
      <div className="flex items-center justify-around max-w-2xl mx-auto px-2 py-1">
        {navItems.map((item) => {
          const isActive = location.pathname === item.path || (location.pathname === '/' && item.path === '/tasks');
          const Icon = item.icon;

          return (
            <button
              key={item.path}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => navigate(item.path)}
              className={`nav-item flex-1 ${isActive ? 'nav-item-active' : 'nav-item-inactive'}`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-primary' : ''}`} />
              <span className="text-[11px] font-medium">{isSolo && item.path === '/league' ? 'Stats' : item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
