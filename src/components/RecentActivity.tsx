import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { canOpenMatch, mapName } from './MatchCard';
import { cn } from '../lib/utils';

type ActivityMatch = {
  id: string;
  time?: number;
  map?: string | null;
  score?: string | null;
  status?: string;
};

const dayMs = 86_400_000;
const windowDays = 90;
const tones = ['bg-white/[0.045]', 'bg-success/25', 'bg-success/55', 'bg-success'];
const monthFormat = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

function intensity(count: number) {
  if (count >= 5) return 3;
  if (count >= 3) return 2;
  return count > 0 ? 1 : 0;
}

function describeDay(day: number, count: number) {
  return dateFormat.format(day * dayMs) + ' · ' + count + (count === 1 ? ' match' : ' matches');
}

export default function RecentActivity({ matches, from, onReviews }: {
  matches: ActivityMatch[];
  from: string;
  onReviews: () => void;
}) {
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const today = Math.floor(Date.now() / dayMs);
  const firstDay = today - windowDays + 1;
  const firstMonday = firstDay - (new Date(firstDay * dayMs).getUTCDay() + 6) % 7;
  const weeks = Math.ceil((today - firstMonday + 1) / 7);
  const { matchesByDay, total } = useMemo(() => {
    const matchesByDay = new Map<number, ActivityMatch[]>();
    let total = 0;
    for (const match of matches) {
      const day = Math.floor((match.time ?? 0) * 1000 / dayMs);
      if (!Number.isFinite(day) || day < firstDay || day > today) continue;
      const dayMatches = matchesByDay.get(day) ?? [];
      dayMatches.push(match);
      matchesByDay.set(day, dayMatches);
      total++;
    }
    return { matchesByDay, total };
  }, [matches, firstDay, today]);

  const selectedMatches = selectedDay === null ? undefined : matchesByDay.get(selectedDay);
  const months = Array.from({ length: weeks }, (_, week) => {
    const day = Math.max(firstMonday + week * 7, firstDay);
    const date = new Date(day * dayMs);
    if (week > 0 && date.getUTCDate() > 7) return null;
    return { week, label: monthFormat.format(date) };
  });

  return (
    <section className="rated-glow-card flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-surface/85" aria-label="Recent activity">
      <h3 className="border-b border-white/5 bg-white/[0.035] px-3 py-3 text-center font-mono text-[11px] font-bold uppercase tracking-[0.17em] text-white/70">
        Recent activity
      </h3>
      <div className="flex flex-1 flex-col px-3 pb-3 pt-4">
        <div onMouseLeave={() => setHoveredDay(null)}>
          <div aria-hidden="true" className="mb-1 grid h-3.5 gap-0.5 font-mono text-[11px] uppercase leading-none text-white/60"
            style={{ gridTemplateColumns: '1.5rem repeat(' + weeks + ', minmax(0, 1fr))' }}>
            {months.map(month => month && <span key={month.week} className="whitespace-nowrap" style={{ gridColumnStart: month.week + 2 }}>{month.label}</span>)}
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-0.5"
            style={{ gridTemplateColumns: '1.5rem repeat(' + weeks + ', minmax(0, 1fr))' }}>
            {['', 'Tue', '', 'Thu', '', 'Sat', ''].map((label, index) => (
              <span key={index} aria-hidden="true" className="flex items-center font-mono text-[11px] uppercase leading-none text-white/55">{label}</span>
            ))}
              {Array.from({ length: weeks * 7 }, (_, index) => {
                const day = firstMonday + index;
                if (day < firstDay || day > today) return <span key={day} aria-hidden="true" />;
                const count = matchesByDay.get(day)?.length ?? 0;
                const label = describeDay(day, count);
                const tone = cn('aspect-square min-w-0 rounded-[2px]', tones[intensity(count)]);
                return count ? (
                  <button key={day} type="button" aria-label={label} aria-pressed={selectedDay === day}
                    onMouseEnter={() => setHoveredDay(day)} onFocus={() => setHoveredDay(day)} onBlur={() => setHoveredDay(null)}
                    onClick={() => setSelectedDay(current => current === day ? null : day)}
                    className={cn(tone, 'cursor-pointer motion-safe:transition-[filter] hover:brightness-150 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-white aria-pressed:ring-1 aria-pressed:ring-white/80')} />
                ) : <span key={day} title={label} onMouseEnter={() => setHoveredDay(day)} className={tone} />;
              })}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-1 border-t border-white/10 pt-2.5">
          <p className="font-mono text-[11px] uppercase text-white/60"><strong className="mr-1 text-sm tabular-nums text-white">{total}</strong> matches (90d)</p>
          <div aria-label="Activity levels: 0, 1 to 2, 3 to 4, 5 or more matches" className="flex items-center gap-0.5 font-mono text-[11px] text-white/60">
            <span>0</span>
            {tones.map(tone => <span key={tone} aria-hidden="true" className={cn('size-2 rounded-[2px]', tone)} />)}
            <span>5+</span>
          </div>
        </div>
        <p className="mt-1 min-h-4 font-mono text-[11px] text-white/60">
          {hoveredDay !== null ? describeDay(hoveredDay, matchesByDay.get(hoveredDay)?.length ?? 0) :
            selectedMatches && selectedDay !== null ? describeDay(selectedDay, selectedMatches.length) : total ? 'Select a day to see its matches.' : 'No recorded activity in this period.'}
        </p>
        {selectedMatches && (
          <ul className="mt-1 max-h-44 space-y-1 overflow-y-auto">
            {selectedMatches.map(match => {
              const label = <><span className="truncate capitalize">{mapName(match.map)}</span>{match.score && <span className="shrink-0 tabular-nums">{match.score}</span>}</>;
              const row = 'flex min-h-8 items-center justify-between gap-2 rounded-md bg-background/60 px-2 text-xs text-white/80';
              return <li key={match.id}>{canOpenMatch(match.id, match.status)
                ? <Link to={'/match/' + encodeURIComponent(match.id)} state={{ from }} className={cn(row, 'hover:text-accent focus-visible:outline-2 focus-visible:outline-accent')}>{label}</Link>
                : <div className={row}>{label}</div>}</li>;
            })}
          </ul>
        )}
        <div className="mt-auto pt-3">
          <button type="button" onClick={onReviews}
            className="min-h-10 w-full cursor-pointer rounded-lg border border-white/15 bg-background/60 px-2 text-xs font-semibold text-white/85 transition-colors hover:border-accent/50 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
            View Community Reviews
          </button>
        </div>
      </div>
    </section>
  );
}

