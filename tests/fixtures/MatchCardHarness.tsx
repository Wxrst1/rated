import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { PlayerMatchCard,PlayerMatchTable } from '../../src/components/MatchCard';

export default function MatchCardHarness({match,table}:{match:any;table:boolean}) {
  return <MemoryRouter>{table
    ? <PlayerMatchTable matches={[match]} from="/player/76561199834318197?tab=matches" />
    : <PlayerMatchCard match={match} from="/player/76561199834318197?tab=matches" />}</MemoryRouter>;
}
