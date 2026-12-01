import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { Bug, CheckCircle2, Send, X } from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';

type FeedbackCategory = 'bug' | 'idea' | 'other';

export default function FeedbackButton() {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const page = `${pathname}${search}`;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5 || sending) {
      setError('Write at least 5 characters describing the issue or idea.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, message: trimmed, page }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Could not send feedback right now.');
      setSent(true);
      setMessage('');
      setTimeout(() => {
        setSent(false);
        setOpen(false);
      }, 1800);
    } catch (err: any) {
      setError(err?.message || 'Could not send feedback right now.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          setSent(false);
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--rg-border)] bg-[var(--rg-surface)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:border-[var(--rg-accent)]/50 hover:text-[var(--rg-accent)]"
      >
        <Bug size={12} aria-hidden="true" />
        <span>Report bug / Feedback</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-modal-title"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-[var(--rg-n-950)]/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sending) setOpen(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[var(--rg-n-900)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Bug size={15} className="text-[var(--rg-accent)]" aria-hidden="true" />
                <h2 id="feedback-modal-title" className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                  Report Bug or Feedback
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close feedback dialog"
                onClick={() => !sending && setOpen(false)}
                className="inline-flex cursor-pointer items-center justify-center rounded-lg p-1 text-[var(--rg-text-3)] hover:bg-white/10 hover:text-white"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {sent ? (
              <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center">
                <CheckCircle2 size={28} className="text-[var(--rg-good)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-white">Report sent — thank you!</p>
                <p className="font-mono text-[11px] text-[var(--rg-text-3)]">Page attached: {page}</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Type</span>
                  <SegmentedControl
                    label="Feedback category"
                    size="sm"
                    value={category}
                    onChange={(v) => setCategory(v as FeedbackCategory)}
                  >
                    <SegmentedControlItem value="bug" label="Bug" />
                    <SegmentedControlItem value="idea" label="Idea" />
                    <SegmentedControlItem value="other" label="Other" />
                  </SegmentedControl>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="feedback-message" className="block font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                    Details
                  </label>
                  <textarea
                    id="feedback-message"
                    rows={4}
                    maxLength={1000}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="What happened, or what should we improve?"
                    className="w-full resize-none rounded-xl border border-white/15 bg-[var(--rg-n-950)] px-3.5 py-2.5 text-sm text-white placeholder:text-[var(--rg-text-3)] focus:border-[var(--rg-accent)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between font-mono text-[11px] text-[var(--rg-text-3)]">
                    <span className="truncate">Page: {page}</span>
                    <span className="shrink-0 tabular-nums">{message.length}/1000</span>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-bad-soft)] px-3 py-2 text-xs text-white">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    disabled={sending}
                    className="cursor-pointer rounded-lg border border-white/10 px-3.5 py-2 text-xs font-semibold text-[var(--rg-text-2)] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending || message.trim().length < 5}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--rg-accent)] px-4 py-2 text-xs font-bold text-[var(--rg-on-accent)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send size={13} aria-hidden="true" />
                    <span>{sending ? 'Sending…' : 'Send report'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
