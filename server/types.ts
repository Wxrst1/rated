import type { SupabaseClient } from '@supabase/supabase-js';
export type DatabaseClient = SupabaseClient<any>;
export interface ServerDependencies {
    supabase: DatabaseClient;
    redis: typeof import('../lib/redis').default;
    getCached: typeof import('../lib/redis').getCached;
    demoQueue: typeof import('../lib/matchQueue').demoQueue;
    queueUserSync: typeof import('../lib/matchQueue').queueUserSync;
    reanalyzeMatches: typeof import('../lib/matchQueue').reanalyzeMatches;
    recoverReplayLinks: typeof import('../lib/matchQueue').recoverReplayLinks;
    getBotStatus: typeof import('../lib/demoDownloader').getBotStatus;
    isBotReady: typeof import('../lib/demoDownloader').isBotReady;
    getSteamPlayer: ReturnType<typeof import('./services/playerLookup').createPlayerLookup>['getSteamPlayer'];
    resolveVanityName: ReturnType<typeof import('./services/playerLookup').createPlayerLookup>['resolveVanityName'];
    fetchSteamMatches: ReturnType<typeof import('./services/playerLookup').createPlayerLookup>['fetchSteamMatches'];
    resolveSteamProfiles: ReturnType<typeof import('./services/steamProfiles').createSteamProfiles>['resolveSteamProfiles'];
    production: boolean;
    STEAM_API_KEY?: string;
    passport: typeof import('passport').default;
}
