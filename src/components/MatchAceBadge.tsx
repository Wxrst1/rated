export default function MatchAceBadge({count}:{count?:number}) {
  if(!Number.isInteger(count)||count<=0)return null;
  return <span className="inline-flex shrink-0 items-center rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-accent"
    title="Five opponent kills in one round (5K)">{count} {count===1?'Ace':'Aces'}</span>;
}
