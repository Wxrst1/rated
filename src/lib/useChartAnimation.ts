import { useEffect, type RefObject } from 'react';
import { animate, createScope } from 'animejs';

export function useChartAnimation(root: RefObject<HTMLElement | null>, revision: string) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const scope = createScope({
      root: element,
      mediaQueries: { reducedMotion: '(prefers-reduced-motion: reduce)' },
    }).add(context => {
      if (context.matches.reducedMotion) return;

      const cards = element.querySelectorAll<HTMLElement>('[data-animate-card]');
      const bars = element.querySelectorAll<HTMLElement>('[data-animate-bar]');
      if (cards.length) animate(cards, {
        opacity: [0.65, 1],
        translateY: [6, 0],
        delay: (_, index) => Math.min(index, 8) * 18,
        duration: 260,
        ease: 'out(3)',
      });
      if (bars.length) animate(bars, {
        scaleY: [0.15, 1],
        delay: (_, index) => (index % 12) * 9,
        duration: 340,
        ease: 'out(3)',
      });
      element.querySelectorAll<SVGPathElement>('[data-animate-line]').forEach(path => {
        animate(path, {
          clipPath: ['inset(-8px 100% -8px -8px)', 'inset(-8px -8px -8px -8px)'],
          duration: 600,
          ease: 'out(3)',
        });
      });
    });

    return () => scope.revert();
  }, [root, revision]);
}
