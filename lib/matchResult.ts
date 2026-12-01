export function hasConfirmedResult(match: {result?: string; status?: string}) {
  return !['SYNCING', 'ANALYSIS_UNAVAILABLE'].includes(match.status ?? '')
    && ['WIN', 'LOSS', 'TIE'].includes(match.result ?? '');
}
