import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Gift,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Action, Panel } from '../ui';
import { cn } from '../../lib/utils';

interface PricedDropItem {
  displayName: string;
  marketHashName: string;
  category: 'case' | 'skin' | 'graffiti' | 'charm' | 'sticker' | 'other';
  wear: string | null;
  priceUsd: number | null;
  minPriceUsd: number | null;
  maxPriceUsd: number | null;
  isRange: boolean;
  matchedMarketName: string | null;
  priceProvider?: 'skinport' | 'steam' | null;
  marketable?: boolean;
  recommended: boolean;
  rank: number;
}

interface CarePackageResult {
  mode: 'care-package';
  items: PricedDropItem[];
  top2TotalUsd: number | null;
  priceSource: string;
  pricingAvailable?: boolean;
}

function formatUsd(val: number): string {
  if (val >= 100) return `$${Math.round(val).toLocaleString()}`;
  return `$${val.toFixed(2)}`;
}

async function compressImageToDataUrl(file: Blob): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = bitmapUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export default function ScreenshotTools() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [careResult, setCareResult] = useState<CarePackageResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runScan = useCallback(async (file: Blob) => {
    setLoading(true);
    setError(null);
    setCareResult(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPreviewUrl(dataUrl);
      const res = await fetch('/api/tools/vision-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/vnd.rated.vision+json' },
        body: JSON.stringify({ mode: 'care-package', imageBase64: dataUrl }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || `Scan failed (${res.status})`);
      }
      setCareResult(payload as CarePackageResult);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to scan screenshot.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void runScan(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [runScan]);

  const handleFileChange = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a PNG, JPG, or WebP screenshot.');
      return;
    }
    void runScan(file);
  };

  const resetAll = () => {
    setPreviewUrl(null);
    setError(null);
    setCareResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const pricedCount = careResult?.items.filter(item => item.priceUsd !== null).length ?? 0;
  const hasMissingPrices = careResult?.items.some(item => item.marketable !== false && item.priceUsd === null);
  const usesSteam = careResult?.items.some(item => item.priceProvider === 'steam');

  return (
    <section aria-labelledby="weekly-drop-pricer-heading" className="space-y-4">
      <Panel className="min-w-0 space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Gift size={18} className="text-[var(--rg-accent)]" aria-hidden="true" />
              <h2 id="weekly-drop-pricer-heading" className="text-base font-bold text-[var(--rg-text)] sm:text-lg">
                Weekly Care Package Pricer
              </h2>
              <span className="rounded-full border border-[var(--rg-accent)]/35 bg-[var(--rg-accent)]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-accent)]">
                Live Prices
              </span>
              <InfoTip
                size="sm"
                label="About Weekly Care Package Pricer"
                content="Take a screenshot of your 4 CS2 Weekly Care Package drops (Win+Shift+S or PrintScreen) and press Ctrl+V here. Rated reads all 4 items in any game language, matches live Skinport USD market prices, and highlights the 2 most profitable picks."
              />
            </div>
            <p className="text-xs leading-relaxed text-[var(--rg-text-2)] sm:text-sm">
              Paste a screenshot of your CS2 Weekly Care Package (4 drops) to check live market prices and instantly see the 2 most profitable items to claim.
            </p>
          </div>

          <span className="hidden items-center gap-1.5 text-xs text-[var(--rg-text-3)] sm:inline-flex">
            <span>Paste anywhere</span>
            <Kbd keys="mod+v" />
          </span>
        </div>

        {/* Drop / Paste Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileChange(e.dataTransfer.files);
          }}
          onClick={() => !loading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !loading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={cn(
            'relative flex min-h-[145px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-6 text-center transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]',
            dragOver
              ? 'border-[var(--rg-accent)] bg-[var(--rg-accent)]/10'
              : 'border-[var(--rg-border)] bg-[var(--rg-bg)]/65 hover:border-[var(--rg-accent)]/50 hover:bg-[var(--rg-bg)]/90'
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => handleFileChange(e.target.files)}
          />
          {loading ? (
            <>
              <Loader2 size={24} className="animate-spin text-[var(--rg-accent)]" aria-hidden="true" />
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text)]">
                Reading drops &amp; fetching live market prices…
              </div>
            </>
          ) : previewUrl ? (
            <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-between">
              <div className="flex items-center gap-3 text-left">
                <img
                  src={previewUrl}
                  alt="Uploaded Weekly Care Package screenshot"
                  className="h-16 w-28 rounded-lg border border-white/10 object-cover"
                />
                <div>
                  <div className="text-xs font-semibold text-[var(--rg-text)]">Screenshot loaded</div>
                  <div className="font-mono text-[11px] text-[var(--rg-text-3)]">
                    Click or press Ctrl+V to scan another Weekly Drop
                  </div>
                </div>
              </div>
              <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">
                <Action
                  type="button"
                  variant="secondary"
                  label="Clear"
                  icon={<RotateCcw size={13} aria-hidden="true" />}
                  onClick={resetAll}
                />
              </div>
            </div>
          ) : (
            <>
              <span className="flex size-10 items-center justify-center rounded-xl border border-[var(--rg-accent)]/30 bg-[var(--rg-accent)]/10 text-[var(--rg-accent)]">
                <ImagePlus size={20} aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--rg-text)]">
                  Press <span className="font-mono text-[var(--rg-accent)]">Ctrl+V</span> to paste your Weekly Drop screenshot, or click to upload
                </p>
                <p className="font-mono text-[11px] text-[var(--rg-text-3)]">
                  PNG, JPG, WebP · Auto-compressed · Supports EN / PT / ES CS2 UI
                </p>
              </div>
            </>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-bad)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--rg-bad)]"
          >
            {error}
          </div>
        )}

        {careResult && (
          <div className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={15} className="text-[var(--rg-accent)]" aria-hidden="true" />
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--rg-text)]">
                  {pricedCount === 0
                    ? 'Detected items'
                    : hasMissingPrices ? 'Best among priced items' : 'Recommended Top 2 Picks'}
                </h3>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                {pricedCount >= 2 && !usesSteam && careResult.top2TotalUsd !== null && (
                  <span className="rounded-md border border-[var(--rg-good)]/40 bg-[var(--rg-good)]/12 px-2.5 py-1 font-bold text-[var(--rg-good)] tabular-nums">
                    Top 2 Total: {formatUsd(careResult.top2TotalUsd)}
                  </span>
                )}
              </div>
            </div>

            {usesSteam && <p className="text-sm text-[var(--rg-text-2)]">Steam prices are Steam Wallet estimates. Skinport prices are shown separately in USD.</p>}
            {hasMissingPrices && (
              <p role="status" className="text-sm text-[var(--rg-text-2)]">
                {careResult.pricingAvailable === false && pricedCount === 0
                  ? 'The price catalog is temporarily unavailable. Try again in a minute.'
                  : pricedCount === 0
                  ? 'No market prices are available for these items. A recommendation could not be calculated.'
                  : 'Some prices are unavailable. The ranking only compares items with a known price.'}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {careResult.items.map((item, idx) => (
                <div
                  key={`${item.marketHashName}-${idx}`}
                  className={cn(
                    'flex min-w-0 flex-col justify-between rounded-xl border p-3.5',
                    item.recommended
                      ? 'border-[var(--rg-good)]/45 bg-[var(--rg-good)]/[0.07]'
                      : 'border-[var(--rg-border)] bg-[var(--rg-bg)]/60'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.recommended ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-good)]/45 bg-[var(--rg-good)]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[var(--rg-good)]">
                            <Award size={11} aria-hidden="true" />
                            #{item.rank} {hasMissingPrices ? 'Priced pick' : item.rank === 1 ? 'Best Pick' : '2nd Pick'}
                          </span>
                        ) : item.priceUsd !== null && !hasMissingPrices ? (
                          <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[var(--rg-text-3)]">
                            #{item.rank} Skip
                          </span>
                        ) : null}
                        <span className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                          {item.category}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-sm font-bold text-[var(--rg-text)]" title={item.marketHashName}>
                        {item.marketHashName}
                      </p>
                      {item.displayName && item.displayName.toLowerCase() !== item.marketHashName.toLowerCase() && (
                        <p className="truncate font-mono text-[11px] text-[var(--rg-text-3)]">
                          Detected: {item.displayName}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right font-mono tabular-nums">
                      {item.priceUsd !== null ? (
                        <>
                          <div className={cn('text-base font-black', item.recommended ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text)]')}>
                            {formatUsd(item.priceUsd)}
                          </div>
                          <div className="text-[11px] text-[var(--rg-text-3)]">{item.priceProvider === 'steam' ? 'Steam Market' : 'Skinport'}</div>
                          {item.isRange && item.minPriceUsd !== null && item.maxPriceUsd !== null && (
                            <div className="text-[11px] text-[var(--rg-text-3)]">
                              {formatUsd(item.minPriceUsd)}–{formatUsd(item.maxPriceUsd)}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[var(--rg-text-3)]">{item.marketable === false ? 'Not marketable' : 'Price unavailable'}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </section>
  );
}
