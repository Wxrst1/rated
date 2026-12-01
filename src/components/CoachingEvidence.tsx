import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import type { CoachSampleQuality } from '../../lib/coachEvidence';

const labels: Record<string,string> = { adr:'ADR', kast:'KAST', rating:'Rated rating', hs_percent:'HS %', accuracy:'Accuracy', avg_time_to_damage:'Time to damage', avg_reaction_time:'Reaction time', avg_crosshair_dist:'Crosshair placement' };
const date = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-GB', {day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value)) : 'Unavailable';

export default function CoachingEvidence({ quality }: { quality: CoachSampleQuality }) {
  return <VStack gap={2} padding={3} as="section" className="border border-dashed border-warning/40 rounded-lg">
    <Text type="label">{quality.status === 'ready' ? 'Sample threshold met · experimental interpretation' : 'More audited matches needed'}</Text>
    <Text type="supporting" hasTabularNumbers>{quality.auditedMatches} matches with consistent round checks · {quality.recordedMatches} recorded · minimum {quality.requiredMatches}</Text>
    <Text type="supporting">{date(quality.period.from)} — {date(quality.period.to)} · UTC</Text>
    <details>
      <summary className="cursor-pointer text-accent focus-visible:outline focus-visible:outline-accent">View the sample behind each metric</summary>
      <VStack gap={1} paddingBlock={2}>
        {Object.entries(quality.metricSamples).map(([key, count]) => <HStack key={key} justify="between" gap={3}>
          <Text type="supporting">{labels[key] || key}</Text><Text type="code" hasTabularNumbers>{count}/{quality.recordedMatches}</Text>
        </HStack>)}
      </VStack>
    </details>
    <Text type="supporting">Automated consistency is not independent validation. Advanced metrics remain estimates; sample counts do not establish fair play.</Text>
  </VStack>;
}
