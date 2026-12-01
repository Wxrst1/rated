/** Original generated cinematic artwork; decorative, never match evidence. */
export default function HeroBackdrop() {
  return (
    <div className="rg-cinema-art" aria-hidden="true">
      <img
        src="/art/rated-cinematic-branded-v3.jpg"
        alt=""
        width="1672"
        height="941"
        fetchPriority="high"
        decoding="async"
      />
      <div className="rg-cinema-shade" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, color-mix(in srgb, var(--rg-n-950) 94%, transparent) 0%, color-mix(in srgb, var(--rg-n-950) 82%, transparent) 48%, color-mix(in srgb, var(--rg-n-950) 64%, transparent) 100%), linear-gradient(0deg, var(--rg-n-950) 0%, transparent 45%, color-mix(in srgb, var(--rg-n-950) 45%, transparent) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 46% 52% at 78% 42%, color-mix(in srgb, var(--rg-accent) 9%, transparent), transparent 72%), radial-gradient(ellipse 38% 44% at 18% 18%, color-mix(in srgb, var(--rg-info) 8%, transparent), transparent 70%)',
        }}
      />
    </div>
  );
}
