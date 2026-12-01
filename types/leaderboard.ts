export type Region = 
  | 'NorthAmerica' 
  | 'SouthAmerica' 
  | 'Europe' 
  | 'Asia' 
  | 'Australia' 
  | 'Africa' 
  | 'China';

export interface LeaderboardEntry {
  rank: number;
  score: number;
  name: string;
  wins?: number;
  losses?: number;
  ties?: number;
  winRate?: number;
}

export interface FaceitLeaderboardEntry {
  rank: number;
  nickname: string;
  avatar: string;
  elo: number;
  level: number;
  country: string;
  faceitId: string;
}
