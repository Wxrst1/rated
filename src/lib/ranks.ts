const rankAssets = import.meta.glob('../assets/{premier,competitive,wingman,faceit}/*', {
  eager: true, import: 'default', query: '?url',
}) as Record<string, string>;

const rankAsset = (file: string) => rankAssets[`../assets/${file}`];

export const getPremierColor = (rating: number) => {
  if (rating < 1) return '#999999';
  if (rating < 5000) return '#999999';
  if (rating < 10000) return '#5CCBEE';
  if (rating < 15000) return '#4B69FF';
  if (rating < 20000) return '#8847FF';
  if (rating < 25000) return '#D32CE6';
  if (rating < 30000) return '#EB4B4B';
  return '#E4AE39';
};

export const getPremierBadge = (rating: number) => {
  if (rating < 1) return rankAsset('premier/rating.gray.png');
  if (rating < 5000) return rankAsset('premier/rating.gray.png');
  if (rating < 10000) return rankAsset('premier/rating.light-blue.png');
  if (rating < 15000) return rankAsset('premier/rating.blue.png');
  if (rating < 20000) return rankAsset('premier/rating.purple.png');
  if (rating < 25000) return rankAsset('premier/rating.pink.png');
  if (rating < 30000) return rankAsset('premier/rating.red.png');
  return rankAsset('premier/rating.gold.png');
};

export const getCompRankName = (rankId: number) => {
  const mapping: Record<number, string> = {
    0: 'Unranked',
    1: 'Silver I', 2: 'Silver II', 3: 'Silver III', 4: 'Silver IV', 
    5: 'Silver Elite', 6: 'Silver Elite Master',
    7: 'Gold Nova I', 8: 'Gold Nova II', 9: 'Gold Nova III', 10: 'Gold Nova Master',
    11: 'Master Guardian I', 12: 'Master Guardian II', 13: 'Master Guardian Elite',
    14: 'Distinguished Master Guardian', 15: 'Legendary Eagle', 16: 'Legendary Eagle Master',
    17: 'Supreme Master First Class', 18: 'Global Elite'
  };
  return mapping[rankId] || 'Unranked';
};

export const getCompRankIcon = (rankId: number) => {
  if (!rankId || rankId <= 0) return rankAsset('competitive/unranked.png');
  
  const mapping: Record<number, string> = {
    1: 'silver1.png', 2: 'silver2.png', 3: 'silver3.png', 4: 'silver4.png', 
    5: 'silver_elite.png', 6: 'silver_elite_master.png',
    7: 'gold_nova1.png', 8: 'gold_nova2.png', 9: 'gold_nova3.png', 10: 'gold_nova_master.png',
    11: 'master_guardian1.png', 12: 'master_guardian2.png', 13: 'master_guardian_elite.png',
    14: 'distinguished_master_guardian.png', 15: 'legendary_Eagle.png', 16: 'legendary_Eagle_master.png',
    17: 'supreme_master_first_class.png', 18: 'global_elite.png'
  };
  
  return rankAsset(`competitive/${mapping[rankId] || 'unranked.png'}`);
};

export const getWingmanRankName = (rankId: number) => {
  const mapping: Record<number, string> = {
    0: 'Unranked',
    1: 'Silver I', 2: 'Silver II', 3: 'Silver III', 4: 'Silver IV', 
    5: 'Silver Elite', 6: 'Silver Elite Master',
    7: 'Gold Nova I', 8: 'Gold Nova II', 9: 'Gold Nova III', 10: 'Gold Nova Master',
    11: 'Master Guardian I', 12: 'Master Guardian II', 13: 'Master Guardian Elite',
    14: 'Distinguished Master Guardian', 15: 'Legendary Eagle', 16: 'Legendary Eagle Master',
    17: 'Supreme Master First Class', 18: 'Global Elite'
  };
  return mapping[rankId] || 'Unranked';
};

export const getWingmanRankIcon = (rankId: number) => {
  if (!rankId || rankId <= 0 || rankId > 18) return rankAsset('wingman/0.svg');
  return rankAsset(`wingman/${rankId}.svg`);
};

export const getFaceitIcon = (level: number) => {
  if (!level || level <= 0) return undefined;
  return rankAsset(`faceit/${level} (1).svg`);
};

export const getRankIcon = (gameMode: string, rating: number) => {
  const mode = (gameMode || '').toLowerCase();
  
  if (mode === 'premier' || rating > 100) {
    return getPremierBadge(rating);
  }
  
  if (mode === 'wingman') {
    return getWingmanRankIcon(rating);
  } else if (mode === 'faceit') {
    return getFaceitIcon(rating);
  } else {
    // Default to competitive for official matches
    return getCompRankIcon(rating);
  }
};
