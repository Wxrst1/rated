import { useState, type ImgHTMLAttributes } from 'react';
import { cn } from '../lib/utils';

interface SmoothImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  placeholderClassName?: string;
}

/**
 * Blur-up LQIP placeholder image: renders a soft obsidian shimmer until decoded,
 * then cross-fades cleanly from blurred to sharp with zero layout shift.
 */
export default function SmoothImage({
  className,
  placeholderClassName,
  onLoad,
  onError,
  ...props
}: SmoothImageProps) {
  const [loaded, setLoaded] = useState(false);

  return (
    <span className={cn('relative block overflow-hidden bg-[var(--rg-n-900)]', placeholderClassName)}>
      {!loaded && (
        <span
          aria-hidden="true"
          className="rated-skeleton pointer-events-none absolute inset-0"
        />
      )}
      <img
        {...props}
        onLoad={(e) => {
          setLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          setLoaded(true);
          onError?.(e);
        }}
        className={cn(
          'transition-[opacity,filter] duration-300 ease-out',
          loaded ? 'opacity-100 blur-0' : 'opacity-0 blur-sm',
          className
        )}
      />
    </span>
  );
}
