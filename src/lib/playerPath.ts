export function playerPath(query: string) {
  const input = query.trim();
  if (!input) return null;
  const profile = input.match(/^(?:https?:\/\/)?steamcommunity\.com\/(?:id|profiles)\/([\w-]+)(?:[/?#]|$)/i);
  return '/player/' + encodeURIComponent(profile?.[1] || input);
}
