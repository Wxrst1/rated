export type Point3 = { x: number; y: number; z: number };

export type SmokeWindow = {
  center: Point3;
  startTick: number;
  endTick: number;
};

export type BlindEvent = {
  user_steamid?: string;
  tick: number;
  blind_duration: number;
};

export function buildBlindWindows(events: BlindEvent[], ticksPerSecond: number) {
  const byPlayer = new Map<string, Array<{ startTick: number; endTick: number }>>();
  for (const { user_steamid: player, tick, blind_duration: duration } of events) {
    if (!player || !Number.isInteger(tick) || !Number.isFinite(duration) || duration <= 0) continue;
    const windows = byPlayer.get(player) ?? [];
    windows.push({ startTick: tick, endTick: tick + Math.ceil(duration * ticksPerSecond) });
    byPlayer.set(player, windows);
  }
  return (player: string, startTick: number, endTick: number) =>
    byPlayer.get(player)?.some(window => window.startTick <= endTick && window.endTick > startTick) ?? false;
}

export function segmentIntersectsSphere(from: Point3, to: Point3, center: Point3, radius: number): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((center.x - from.x) * dx + (center.y - from.y) * dy + (center.z - from.z) * dz) / lengthSquared,
  ));
  const x = from.x + dx * projection - center.x;
  const y = from.y + dy * projection - center.y;
  const z = from.z + dz * projection - center.z;
  return x * x + y * y + z * z <= radius * radius;
}

export function buildSmokeWindows(detonations: any[], expirations: any[], ticksPerSecond: number): SmokeWindow[] {
  const expirationByEntity = new Map<number, number[]>();
  for (const event of expirations) {
    const id = event.entityid;
    const ticks = expirationByEntity.get(id) ?? [];
    ticks.push(event.tick);
    expirationByEntity.set(id, ticks);
  }

  return detonations.flatMap(event => {
    const { x, y, z, tick } = event;
    if (![x, y, z, tick].every(Number.isFinite)) return [];
    const endTick = expirationByEntity.get(event.entityid)?.find(end => end > tick);
    // Approximate lifetime only when the expiration event is missing.
    return [{ center: { x, y, z: z + 48 }, startTick: tick, endTick: endTick ?? tick + Math.round(20 * ticksPerSecond) }];
  });
}
export type CollisionBox = { min: Point3; max: Point3 };

export function segmentIntersectsBox(from: Point3, to: Point3, box: CollisionBox): boolean {
  let entry = 0;
  let exit = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const delta = to[axis] - from[axis];
    if (delta === 0) {
      if (from[axis] < box.min[axis] || from[axis] > box.max[axis]) return false;
      continue;
    }
    const near = (box.min[axis] - from[axis]) / delta;
    const far = (box.max[axis] - from[axis]) / delta;
    entry = Math.max(entry, Math.min(near, far));
    exit = Math.min(exit, Math.max(near, far));
    if (entry > exit) return false;
  }
  return true;
}
