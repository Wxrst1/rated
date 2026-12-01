import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { segmentIntersectsBox, type Point3 } from './duelVisibility';
import { loadPhysicsMesh } from './physicsMesh';

function isPoint(value: unknown): value is Point3 {
  if (!value || typeof value !== 'object') return false;
  const point = value as Partial<Point3>;
  return [point.x, point.y, point.z].every(Number.isFinite);
}

export async function loadMapCollision(map: string): Promise<((from: Point3, to: Point3) => boolean) | null> {
  const directory = process.env.RATED_MAP_COLLISION_DIR || 'temp-demos/map-collision';
  if (!directory || !/^[a-z0-9_]+$/i.test(map)) return null;
  try {
    return await loadPhysicsMesh(join(directory, map + '.glb'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[TickParser] Could not load physics mesh for', map, error instanceof Error ? error.message : '');
    }
  }
  try {
    const boxes: unknown = JSON.parse(await readFile(join(directory, map + '.json'), 'utf8'));
    if (!Array.isArray(boxes) || !boxes.length || !boxes.every(box =>
      isPoint(box?.min) && isPoint(box?.max) &&
      box.min.x < box.max.x && box.min.y < box.max.y && box.min.z < box.max.z
    )) throw new Error('Expected non-empty collision boxes with ordered bounds');
    return (from, to) => boxes.some(box => segmentIntersectsBox(from, to, box));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[TickParser] Could not load collision data for', map, error instanceof Error ? error.message : '');
    }
    return null;
  }
}
