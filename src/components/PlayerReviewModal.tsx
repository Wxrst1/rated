import { useEffect, useState } from 'react';
import { Check, Lock, MessageSquarePlus, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { mapName } from './MatchCard';
import { cn } from '../lib/utils';

export interface ReviewMatchOption {
  id: string;
  map?: string;
  score?: string;
  result?: string;
  kills?: number;
  deaths?: number;
  assists?: number;
  adr?: number;
}

const POSITIVE_TAGS = [
  'Great Comms',
  'Team Player',
  'Clutch Impact',
  'Calm Under Pressure',
  'Entry / Space Maker',
];

const NEGATIVE_TAGS = [
  'Toxic Comms',
  'No Callouts',
  'AFK / Griefing',
  'Baiting / No Trade',
  'Team Damage',
];

export default function PlayerReviewModal({
  open,
  initialType,
  playerName,
  sharedTeammateMatches,
  isAuthenticated,
  isOwnProfile,
  pending,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialType: 'POSITIVE' | 'NEGATIVE';
  playerName: string;
  sharedTeammateMatches: ReviewMatchOption[];
  isAuthenticated: boolean;
  isOwnProfile: boolean;
  pending?: boolean;
  onClose: () => void;
  onSubmit: (payload: { type: 'POSITIVE' | 'NEGATIVE'; matchId: string; tags: string[] }) => Promise<void> | void;
}) {
  const [type, setType] = useState<'POSITIVE' | 'NEGATIVE'>(initialType);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setSelectedTags([]);
    setSelectedMatchId(sharedTeammateMatches[0]?.id ?? '');
  }, [open, initialType, sharedTeammateMatches]);

  if (!open) return null;

  const canSubmit = isAuthenticated && !isOwnProfile && sharedTeammateMatches.length > 0 && Boolean(selectedMatchId);
  const availableTags = type === 'POSITIVE' ? POSITIVE_TAGS : NEGATIVE_TAGS;
  const selectedMatch = sharedTeammateMatches.find((m) => m.id === selectedMatchId) || null;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 3) return prev;
      return [...prev, tag];
    });
  };

  const switchType = (next: 'POSITIVE' | 'NEGATIVE') => {
    if (next !== type) {
      setType(next);
      setSelectedTags([]);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await onSubmit({
      type,
      matchId: selectedMatchId,
      tags: selectedTags,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rated-review-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[var(--rg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-[var(--rg-n-950)]/70 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/12 text-[var(--rg-accent)]">
              <MessageSquarePlus size={16} aria-hidden="true" />
            </span>
            <div>
              <h2 id="rated-review-modal-title" className="font-display text-sm font-bold text-white">
                Rate Teammate
              </h2>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                For {playerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 text-[var(--rg-text-2)] hover:border-white/25 hover:text-white"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {!isAuthenticated ? (
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[var(--rg-n-950)]/70 p-4 text-xs text-[var(--rg-text-2)]">
              <Lock size={16} className="mt-0.5 shrink-0 text-[var(--rg-accent)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Sign in with Steam required</p>
                <p className="mt-1 leading-relaxed">
                  You must be signed in and have played at least one verified match on the same team as {playerName} to leave +REP or -REP.
                </p>
              </div>
            </div>
          ) : isOwnProfile ? (
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[var(--rg-n-950)]/70 p-4 text-xs text-[var(--rg-text-2)]">
              <Lock size={16} className="mt-0.5 shrink-0 text-[var(--rg-warn)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Cannot review your own profile</p>
                <p className="mt-1 leading-relaxed">
                  Only teammates who shared a verified match with you can submit reputation votes.
                </p>
              </div>
            </div>
          ) : sharedTeammateMatches.length === 0 ? (
            <div className="flex items-start gap-3 rounded-xl border border-[var(--rg-warn)]/35 bg-[var(--rg-warn)]/10 p-4 text-xs text-[var(--rg-text-2)]">
              <Lock size={16} className="mt-0.5 shrink-0 text-[var(--rg-warn)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Shared teammate match required</p>
                <p className="mt-1 leading-relaxed">
                  You can only leave +REP or -REP for players you have played with <strong className="text-white">on the same team</strong> in a verified match.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Review Type Toggle */}
              <div>
                <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
                  Standing Vote
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchType('POSITIVE')}
                    className={cn(
                      'flex cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition-colors duration-150',
                      type === 'POSITIVE'
                        ? 'border-[var(--rg-good)]/60 bg-[var(--rg-good)]/15 text-[var(--rg-good)]'
                        : 'border-white/10 bg-[var(--rg-n-950)]/60 text-[var(--rg-text-2)] hover:border-white/20 hover:text-white'
                    )}
                  >
                    <ThumbsUp size={14} aria-hidden="true" />
                    +REP Positive
                  </button>
                  <button
                    type="button"
                    onClick={() => switchType('NEGATIVE')}
                    className={cn(
                      'flex cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition-colors duration-150',
                      type === 'NEGATIVE'
                        ? 'border-[var(--rg-bad)]/60 bg-[var(--rg-bad)]/15 text-[var(--rg-bad)]'
                        : 'border-white/10 bg-[var(--rg-n-950)]/60 text-[var(--rg-text-2)] hover:border-white/20 hover:text-white'
                    )}
                  >
                    <ThumbsDown size={14} aria-hidden="true" />
                    -REP Negative
                  </button>
                </div>
              </div>

              {/* Required Shared Teammate Match */}
              <div>
                <label
                  htmlFor="rated-review-match"
                  className="mb-2 block font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]"
                >
                  Shared Teammate Match ({sharedTeammateMatches.length})
                </label>
                <select
                  id="rated-review-match"
                  value={selectedMatchId}
                  onChange={(e) => setSelectedMatchId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[var(--rg-n-950)] px-3 py-2 font-mono text-xs text-white focus:border-[var(--rg-accent)] focus:outline-none"
                >
                  {sharedTeammateMatches.slice(0, 15).map((m) => (
                    <option key={m.id} value={m.id}>
                      {mapName(m.map)} · {m.score || '—'} ({m.result || '—'})
                      {typeof m.kills === 'number' ? ` · ${m.kills}/${m.deaths}/${m.assists}` : ''}
                    </option>
                  ))}
                </select>
                {selectedMatch && (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 px-3 py-2 font-mono text-xs text-[var(--rg-text-2)]">
                    <span className="font-semibold text-white">{mapName(selectedMatch.map)}</span>
                    <span className="tabular-nums">
                      {selectedMatch.score || '—'} · {selectedMatch.kills ?? '—'}/{selectedMatch.deaths ?? '—'}/{selectedMatch.assists ?? '—'}
                      {typeof selectedMatch.adr === 'number' ? ` · ${Math.round(selectedMatch.adr)} ADR` : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* Structured Gameplay Tags */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
                    {type === 'POSITIVE' ? 'What stood out?' : 'What went wrong?'}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
                    {selectedTags.length}/3
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {availableTags.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors duration-150',
                          active
                            ? type === 'POSITIVE'
                              ? 'border-[var(--rg-good)]/55 bg-[var(--rg-good)]/12 text-white'
                              : 'border-[var(--rg-bad)]/55 bg-[var(--rg-bad)]/12 text-white'
                            : 'border-white/10 bg-[var(--rg-n-950)]/55 text-[var(--rg-text-2)] hover:border-white/25 hover:text-white'
                        )}
                      >
                        <span>{tag}</span>
                        {active && <Check size={13} className={type === 'POSITIVE' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]'} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-white/10 bg-[var(--rg-n-950)]/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-white/10 px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text-2)] hover:border-white/25 hover:text-white"
          >
            Close
          </button>
          {canSubmit && (
            <button
              type="button"
              disabled={pending}
              onClick={() => void handleSubmit()}
              className="cursor-pointer rounded-lg border border-[var(--rg-accent)] bg-[var(--rg-accent)] px-5 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--rg-on-accent)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? 'Submitting…' : 'Submit Review'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
