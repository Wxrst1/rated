import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { VStack } from '@astryxdesign/core/VStack';
import { Text } from '@astryxdesign/core/Text';
import { Skeleton } from './LoadingStates';

export default function PlatformCoverage({ stats, isLoading, isUnavailable }: {
  stats: { playerCount: number; matchCount: number; mapCount: number } | null;
  isLoading: boolean;
  isUnavailable: boolean;
}) {
  const metrics = [
    { label: 'Players indexed', value: stats?.playerCount },
    { label: 'Matches indexed', value: stats?.matchCount },
    { label: 'Maps covered', value: stats?.mapCount },
  ];
  return (
    <VStack paddingBlockStart={10} hAlign="center">
    <Grid columns={{ minWidth: 96, max: 3 }} gap={3} width="100%" maxWidth="46rem">
      {metrics.map(metric => (
        <Card key={metric.label}>
          <VStack gap={2} hAlign="center" paddingBlock={2}>
            {isLoading ? <Skeleton className="h-9 w-12" /> :
              <Text type="code" size="3xl" weight="bold" hasTabularNumbers color="primary">{isUnavailable ? '—' : metric.value?.toLocaleString()}</Text>}
            <Text type="code" size="sm" color="secondary" justify="center">{metric.label}</Text>
          </VStack>
        </Card>
      ))}
    </Grid>
    </VStack>
  );
}
