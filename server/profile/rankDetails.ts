import protobuf from 'protobufjs';
// Valve Protobuf mapping for CS2 Premier detailData
const root = protobuf.Root.fromJSON({
    nested: {
        ScoreLeaderboardData: {
            fields: {
                account_entries: {
                    rule: "repeated",
                    type: "AccountWinLoss",
                    id: 5
                }
            },
            nested: {
                AccountWinLoss: {
                    fields: {
                        game_type: { type: "int32", id: 1 },
                        wins: { type: "int32", id: 2 },
                        ties: { type: "int32", id: 3 },
                        losses: { type: "int32", id: 4 }
                    }
                }
            }
        }
    }
});
const ScoreLeaderboardData = root.lookupType("ScoreLeaderboardData");
export const MAP_ID_TO_NAME: Record<number, string> = {
    1: 'de_vertigo',
    2: 'de_ancient',
    3: 'de_mirage',
    4: 'de_nuke',
    5: 'de_overpass',
    6: 'de_inferno',
    7: 'de_anubis',
    8: 'de_dust2',
    12: 'de_mirage',
    13: 'de_inferno',
    14: 'de_nuke',
    15: 'de_vertigo',
    16: 'de_ancient',
    17: 'de_anubis',
    18: 'de_dust2',
};
// Map-Specific Competitive Ranks (CS2 Unified IDs 1-9)
export const RANK_MAP_ID_TO_NAME: Record<number, string> = {
    1: 'de_mirage',
    2: 'de_inferno',
    3: 'de_overpass',
    4: 'de_vertigo',
    5: 'de_ancient',
    6: 'de_nuke',
    7: 'de_anubis',
    8: 'de_dust2',
    9: 'de_office',
};
/**
 * Calculates a forensic "True Skill" score (0-100) based on performance metrics.
 * Weighting: Rating (40%), KD (20%), ADR (20%), KAST (20%)
 */
export function calculateMapSkillRating(stats: {
    rating: number;
    kd: number;
    adr: number;
    kast: number;
}) {
    const { rating = 0, kd = 0, adr = 0, kast = 0 } = stats;
    // Baseline normalization targets: Rating 1.5, KD 1.5, ADR 100, KAST 0.8
    const score = (rating / 1.5) * 40 + (kd / 1.5) * 20 + (adr / 100) * 20 + (kast / 0.8) * 20;
    return Math.max(0, Math.min(100, Math.round(score)));
}
export function decodeDetailData(hexString: string) {
    if (!hexString || hexString === '0')
        return null;
    try {
        const buffer = Buffer.from(hexString, 'hex');
        const message = ScoreLeaderboardData.decode(buffer);
        const object = ScoreLeaderboardData.toObject(message, { defaults: true });
        // Premier = Type 16
        const entries = (object as any).account_entries || [];
        const premier = entries.find((e: any) => e.game_type === 16);
        if (!premier)
            return null;
        const wins = premier.wins || 0;
        const losses = premier.losses || 0;
        const ties = premier.ties || 0;
        const total = wins + losses + ties;
        return {
            wins,
            losses,
            ties,
            winRate: total > 0 ? (wins / total) * 100 : 0
        };
    }
    catch (e) {
        return null;
    }
}
