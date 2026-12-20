import { LoadError } from '@/components/LoadError';
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Link, useNavigate } from 'react-router-dom';
import { Progress } from '@/components/ui/progress';
import { ChevronLeft, ChevronRight, Calendar, Eye, Flag, ListFilter, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DailyCheckinList } from '@/components/checkin';
import { DeviceSyncCard } from '@/components/integrations/DeviceSyncCard';
import { useTasksWithCheckins } from '@/hooks/useTasksWithCheckins';
import { useUserPrimaryLeague } from '@/hooks/useLeagueDetails';
import { getCompetitionWeekPhase, formatWeekKickoff } from '@/lib/competition';
import { isTaskGoalMet } from '@/lib/taskProgress';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

export default function Tasks() {
  const navigate = useNavigate();
  const { data: leagueDetails, isLoading: leagueLoading, error: leagueError, refetch: retryLeague } = useUserPrimaryLeague();
  const [selection, setSelection] = useState<{ day: string; today: string; weekId: string }>();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const currentSeasonId = leagueDetails?.current_season?.id;
  const seasonStatus = leagueDetails?.current_season?.status;
  const currentWeek = leagueDetails?.current_week;
  const today = leagueDetails?.today ?? format(new Date(), 'yyyy-MM-dd');
  const weekPhase = getCompetitionWeekPhase(currentWeek?.start_date, currentWeek?.end_date, today);
  const dateKey = selection && selection.weekId === currentWeek?.id && selection.today === today
    && selection.day >= currentWeek.start_date && selection.day <= today ? selection.day : today;
  const selectedDate = parseISO(dateKey);
  const isLeaderboard = leagueDetails?.game_format === 'leaderboard';
  const isSolo = leagueDetails?.game_format === 'solo';
  const isHeadToHead = leagueDetails?.game_format === 'head_to_head';
  const isSeasonDraft = seasonStatus === 'draft';
  const isSeasonActive = seasonStatus === 'active';
  const isWeekLive = isSeasonActive && weekPhase === 'live' && !currentWeek?.is_locked;
  const isPreseason = isWeekLive && currentWeek?.week_number === 0;
  const activeSeasonId = isWeekLive ? currentSeasonId : undefined;

  const { data: tasks = [], isLoading: tasksLoading, error: tasksError, refetch: retryTasks } = useTasksWithCheckins(activeSeasonId, selectedDate);
  const isToday = dateKey === today;
  const completedCount = tasks.filter(isTaskGoalMet).length;
  const scoringChancesLeft = tasks.filter((task) => !task.todayCheckin).length;
  const progress = tasks.length ? (completedCount / tasks.length) * 100 : 0;
  const selectDay = (date?: Date) => {
    if (!date || !currentWeek) return;
    const day = format(date, 'yyyy-MM-dd');
    if (day >= currentWeek.start_date && day <= today) setSelection({ day, today, weekId: currentWeek.id });
  };
  const moveDay = (offset: number) => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + offset);
    selectDay(next);
  };

  const categories = ['All', ...Array.from(new Set(tasks.map((task) => task.template?.category).filter(Boolean))).map((category) => String(category).replace(/^./, (letter) => letter.toUpperCase()))];
  const filteredTasks = activeCategory && activeCategory !== 'All'
    ? tasks.filter((task) => task.template?.category?.toLowerCase() === activeCategory.toLowerCase())
    : tasks;

  if (leagueLoading) return <div className="min-h-screen grid place-items-center text-muted-foreground" role="status">Loading your tasks…</div>;
  if (leagueError || tasksError) return <div className="min-h-screen px-4 py-12 pb-24"><LoadError label="your tasks" onRetry={() => { void retryLeague(); if (activeSeasonId) void retryTasks(); }} /></div>;

  return (
    <div className="arena-shell min-h-screen pb-24">
      <header className="sticky top-0 z-40 arena-header safe-top">
        <div className="arena-content px-4 sm:px-8 py-4">
          <div className="mb-3 flex items-center justify-between gap-3"><div className="min-w-0"><p className="arena-eyebrow break-words">{leagueDetails?.name || 'Zrizin'}</p><h1 className="font-display text-2xl font-black tracking-tight">Your scorecard</h1></div><Button variant="outline" size="sm" className="shrink-0" onClick={() => navigate('/dashboard')}>Overview</Button></div>
          <div className="flex items-center justify-between mb-3">
            <Button variant="ghost" size="icon" onClick={() => moveDay(-1)} aria-label="Previous day" disabled={!isWeekLive || dateKey === currentWeek?.start_date}>
              <ChevronLeft className="w-5 h-5" />
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" className="gap-2" disabled={!isWeekLive}>
                  <Calendar className="w-4 h-4" />
                  <span className="font-display font-bold">
                    {isWeekLive ? isToday ? 'Today · ' + format(selectedDate, 'MMM d') : format(selectedDate, 'EEE, MMM d') : 'Tasks'}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="center">
                <CalendarComponent mode="single" selected={selectedDate} onSelect={selectDay} defaultMonth={selectedDate} disabled={[{ after: parseISO(today) }, { before: parseISO(currentWeek?.start_date ?? today) }]} initialFocus className={cn('p-3 pointer-events-auto')} />
              </PopoverContent>
            </Popover>
            <Button variant="ghost" size="icon" onClick={() => moveDay(1)} aria-label="Next day" disabled={!isWeekLive || isToday}>
              <ChevronRight className="w-5 h-5" />
            </Button>
          </div>

          {isWeekLive && (
            <div className="arena-feature rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">{isPreseason ? 'Practice Scorecard' : 'Daily Scorecard'}</span>
                <span className="text-sm font-semibold">{completedCount} of {tasks.length} goals hit</span>
              </div>
              <Progress value={progress} className="h-2" />
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Zap className="w-3 h-3" />
                  {scoringChancesLeft === 0 && tasks.length > 0
                    ? 'Everything logged for this day.'
                    : `${scoringChancesLeft} task${scoringChancesLeft === 1 ? '' : 's'} still open`}
                </span>
                <span className="score-text text-sm text-primary">{Math.round(progress)}%</span>
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="arena-content px-4 sm:px-8 py-5">
        {isPreseason && (
          <div className="mb-4 rounded-xl border border-secondary/25 bg-secondary/10 p-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-secondary/20 flex items-center justify-center shrink-0"><Flag className="w-4 h-4 text-secondary" /></div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-secondary font-bold">Preseason</p>
                <p className="font-semibold text-sm mt-0.5">Practice scoring is live</p>
                <p className="text-xs text-muted-foreground mt-1">Try every task now. Practice points reset when Week 1 starts Sunday and do not count toward standings, records, streaks, or Power Plays.</p>
              </div>
            </div>
          </div>
        )}

        {isWeekLive && (
          <>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{isToday ? 'Today’s tasks' : `Tasks for ${format(selectedDate, 'MMM d')}`}</p>
                <p className="text-xs text-muted-foreground">{leagueDetails?.timeZone.replace(/_/g, ' ')} · Manual check-ins</p>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2 rounded-full">
                    <ListFilter className="w-4 h-4" />
                    {activeCategory || 'All tasks'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-3" align="end">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Filter tasks</p>
                  <div className="grid grid-cols-2 gap-2">
                    {categories.map((category) => {
                      const selected = (category === 'All' && !activeCategory) || activeCategory === category;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setActiveCategory(category === 'All' ? null : category)}
                          className={cn(
                            'rounded-xl px-3 py-2 text-sm text-left transition-colors border',
                            selected
                              ? 'bg-primary/15 border-primary/30 text-primary font-semibold'
                              : 'bg-background border-border hover:bg-muted'
                          )}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            {isToday && <DeviceSyncCard tasks={tasks} date={selectedDate} />}
          </>
        )}

        {isSeasonDraft ? (
          <div className="text-center py-12 max-w-sm mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-secondary/15 flex items-center justify-center mx-auto mb-4"><Flag className="w-8 h-8 text-secondary" /></div>
            <p className="text-[10px] uppercase tracking-wider text-secondary font-bold">{isSolo ? 'Setup' : 'Preseason'}</p>
            <h2 className="text-xl font-display font-bold mt-1 mb-2">Week 1 hasn’t been started</h2>
            <p className="text-muted-foreground mb-6">
              {isSolo
                ? 'Finish your Solo scorecard setup, then start tracking immediately.'
                : isLeaderboard
                  ? 'The commissioner can open the leaderboard from League once everyone has joined. Scoring runs Sunday through Saturday.'
                  : 'The commissioner can schedule matchups from League once everyone has joined. Scoring runs Sunday through Saturday.'}
            </p>
            <Button onClick={() => navigate('/league')}>Go to {isSolo ? 'Progress' : 'League'}</Button>
          </div>
        ) : isSeasonActive && weekPhase === 'scheduled' ? (
          <div className="text-center py-12 max-w-sm mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-secondary/15 flex items-center justify-center mx-auto mb-4"><Flag className="w-8 h-8 text-secondary" /></div>
            <p className="text-[10px] uppercase tracking-wider text-secondary font-bold">{isLeaderboard ? 'Leaderboard scheduled' : 'Matchup scheduled'}</p>
            <h2 className="text-xl font-display font-bold mt-1 mb-2">Check-ins unlock {formatWeekKickoff(currentWeek?.start_date)}</h2>
            <p className="text-muted-foreground mb-6">{isLeaderboard ? 'Everyone starts at zero when the Sunday-to-Saturday scoring week opens.' : 'Your opponent is set, but scoring stays locked until the Sunday-to-Saturday week begins.'}</p>
            <Button onClick={() => navigate(isLeaderboard ? '/league' : '/matchup')}>{isLeaderboard ? 'View Leaderboard' : 'View Matchup'}</Button>
          </div>
        ) : !currentSeasonId ? (
          <div className="text-center py-12">
            <div className="text-6xl mb-4">📋</div>
            <h2 className="text-xl font-display font-bold mb-2">No Season Yet</h2>
            <p className="text-muted-foreground mb-4">Join or create a league to start tracking your daily tasks.</p>
            <div className="flex flex-col gap-3 items-center">
              <Button onClick={() => navigate('/league')}>Go to League</Button>
              <Link to="/checkin-demo"><Button variant="outline" className="gap-2"><Eye className="w-4 h-4" />Preview Check-in UI</Button></Link>
            </div>
          </div>
        ) : isWeekLive ? (
          <DailyCheckinList
            key={dateKey}
            tasks={filteredTasks}
            date={selectedDate}
            isLoading={tasksLoading || leagueLoading}
            weekId={currentWeek?.id}
            powerPlayEnabled={isHeadToHead && !isPreseason && isToday}
          />
        ) : (
          <div className="arena-panel text-center p-6 space-y-4">
            <h2 className="font-display font-bold text-xl">Scoring is closed</h2>
            <Button onClick={() => navigate('/league')}>See final results</Button>
          </div>
        )}
      </main>
    </div>
  );
}
