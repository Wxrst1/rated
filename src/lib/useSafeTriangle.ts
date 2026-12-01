import { useCallback, useRef } from 'react';

interface Point {
  x: number;
  y: number;
}

function triangleArea(a: Point, b: Point, c: Point): number {
  return Math.abs((a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)) / 2);
}

/**
 * Classic Amazon Safe Triangle check:
 * Returns true if point `p` lies inside the triangle formed by
 * the previous pointer position `origin` and the two corners of the submenu `c1`, `c2`.
 */
export function isPointInSafeTriangle(p: Point, origin: Point, c1: Point, c2: Point): boolean {
  const total = triangleArea(origin, c1, c2);
  if (total < 1) return false;
  const a1 = triangleArea(p, c1, c2);
  const a2 = triangleArea(origin, p, c2);
  const a3 = triangleArea(origin, c1, p);
  return Math.abs(total - (a1 + a2 + a3)) <= 1.5;
}

/**
 * Prevents hover menus/submenus from closing prematurely while the pointer
 * moves diagonally from the trigger toward the submenu panel.
 */
export function useSafeTriangle() {
  const originRef = useRef<Point | null>(null);

  const recordPointer = useCallback((x: number, y: number) => {
    originRef.current = { x, y };
  }, []);

  const isMovingTowardMenu = useCallback((cursor: Point, menuRect: DOMRect | null): boolean => {
    if (!originRef.current || !menuRect) return false;
    const origin = originRef.current;
    // Choose the two corners facing the origin (below or right)
    const isBelow = menuRect.top >= origin.y;
    const c1: Point = isBelow
      ? { x: menuRect.left - 8, y: menuRect.top }
      : { x: menuRect.left, y: menuRect.top - 8 };
    const c2: Point = isBelow
      ? { x: menuRect.right + 8, y: menuRect.top }
      : { x: menuRect.left, y: menuRect.bottom + 8 };

    return isPointInSafeTriangle(cursor, origin, c1, c2);
  }, []);

  const reset = useCallback(() => {
    originRef.current = null;
  }, []);

  return { recordPointer, isMovingTowardMenu, reset };
}
