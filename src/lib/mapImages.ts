const images = import.meta.glob('../assets/maps/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

export function getMapImage(map?: string | null): string | undefined {
  return images[`../assets/maps/${map?.toLowerCase()}.png`];
}

// Visual thumbnails are separate from calibrated top-down radar images.
const thumbnailMaps = new Set(['de_cache','de_mirage','de_dust2','de_ancient','de_anubis','de_nuke','de_inferno','de_overpass','de_vertigo','de_train']);
export function getMapThumbnail(map?: string | null): string | undefined {
  const key = map?.toLowerCase();
  return key && thumbnailMaps.has(key) ? `/maps/thumbnails/${key}.webp` : undefined;
}
