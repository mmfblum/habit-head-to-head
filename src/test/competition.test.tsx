import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { format, parseISO } from 'date-fns';
import { leagueDay } from '@/lib/date';
import { nextKickoff, getCompetitionWeekPhase } from '@/lib/competition';
import { DailyCheckinList } from '@/components/checkin/DailyCheckinList';
import { TimeCheckinInput } from '@/components/checkin/TimeCheckinInput';
import type { TaskWithTemplate } from '@/types/checkin';

const { submit } = vi.hoisted(() => ({ submit: vi.fn().mockResolvedValue({ scoringEvent: null }) }));
vi.mock('@/hooks/useTasksWithCheckins', () => ({
  useSubmitCheckin: () => ({ mutateAsync: submit, isPending: false }),
}));
vi.mock('@/hooks/usePowerUps', () => ({
  usePowerUps: () => ({ availablePowerups: [], armedPowerups: [], activatePowerUp: {} }),
}));
afterEach(() => { cleanup(); submit.mockClear(); });

describe('friendly competition', () => {
  it('opens on Sunday and locks after Saturday in the league timezone', () => {
    const zone = 'America/New_York';
    const phase = (iso: string) => getCompetitionWeekPhase('2026-12-20', '2026-12-26', leagueDay(zone, new Date(iso)));
    expect(phase('2026-12-20T04:59:59Z')).toBe('scheduled');
    expect(phase('2026-12-20T05:00:00Z')).toBe('live');
    expect(phase('2026-12-27T04:59:59Z')).toBe('live');
    expect(phase('2026-12-27T05:00:00Z')).toBe('completed');
  });
  it('allows same-day Sunday starts, including across the new year', () => {
    expect(format(nextKickoff('2026-12-20'), 'yyyy-MM-dd')).toBe('2026-12-20');
    expect(format(nextKickoff('2026-12-28'), 'yyyy-MM-dd')).toBe('2027-01-03');
  });
  it('sends the selected date when logging and correcting a previous day', async () => {
    const friday = parseISO('2026-12-25');
    const task: TaskWithTemplate = { id: 't', created_at: '', season_id: 's', league_task_config_id: 'c',
      scoring_type: 'threshold', user_custom_task_id: null, task_name: 'Workout', input_type: 'duration',
      config: { scoring_mode: 'binary', threshold: 30, binary_points: 3 } };
    const view = render(<DailyCheckinList tasks={[task]} date={friday} isLoading={false} />);
    expect(screen.queryByText('Verified')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Done +3'));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({date: friday, value: expect.objectContaining({ duration_minutes: 30 })}));
    const logged = { ...task, todayCheckin: { duration_minutes: 30 } } as TaskWithTemplate;
    view.rerender(<DailyCheckinList tasks={[logged]} date={friday} isLoading={false} />);
    fireEvent.click(screen.getByText(/Logged · tap to edit/));
    fireEvent.click(screen.getByText('Missed'));
    expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({date: friday, value: expect.objectContaining({ duration_minutes: 0 })}));
  });
  it('never previews a post-midnight bedtime as early', () => {
    render(<TimeCheckinInput value="00:01" targetTime="23:00" onChange={() => undefined} />);
    expect(screen.getByText(/Target not met/)).toBeInTheDocument();
  });
});
