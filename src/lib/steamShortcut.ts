/** Copyable bookmarklet; executes only when the user runs it on a Steam profile. */
export function steamProfileShortcut(origin: string) {
  const target = new URL(origin);
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Invalid site origin');
  return `javascript:(()=>{if(!/^(www\\.)?steamcommunity\\.com$/i.test(location.hostname)){alert('Open a Steam community profile first.');return;}const p=location.pathname.match(/^\\/(?:id|profiles)\\/([\\w-]+)/);if(!p){alert('Open a player profile first.');return;}window.open(${JSON.stringify(target.origin)}+'/player/'+encodeURIComponent(p[1]),'_blank','noopener,noreferrer');})()`;
}
