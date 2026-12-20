import { addDays, format, parseISO } from 'date-fns';
import { getLocalISODate } from './date';

export type CompetitionWeekPhase = 'scheduled' | 'live' | 'completed';

export function getCompetitionWeekPhase(
  startDate?: string | null,
  endDate?: string | null,
  now: Date | string = new Date()
): CompetitionWeekPhase | null {
  if (!startDate || !endDate) return null;

  const today = typeof now === 'string' ? now : getLocalISODate(now);
  if (today < startDate) return 'scheduled';
  if (today > endDate) return 'completed';
  return 'live';
}

export function nextKickoff(today: string) {
  const localDate = parseISO(today);
  return addDays(localDate, (7 - localDate.getDay()) % 7);
}

export function formatWeekKickoff(startDate?: string | null): string {
  if (!startDate) return 'Sunday';
  return format(parseISO(startDate), 'EEE, MMM d');
}
