import AnalysisReadiness from '../components/AnalysisReadiness';
import WeeklyDrillsCard from '../components/WeeklyDrillsCard';
import type { CoachSampleQuality } from '../../lib/coachEvidence';
import type { CoachSource, WeeklyDrill } from '../../lib/aiCoach';
import { Selector } from '@astryxdesign/core/Selector';
import { hasConfirmedResult } from '../../lib/matchResult';
import MechanicsOverview from '../components/MechanicsOverview';
import CareerCombatBreakdown, { type CareerSampleWindow } from '../components/CareerCombatBreakdown';
import MapVetoAdvisor from '../components/MapVetoAdvisor';
import PremierProgress from '../components/PremierProgress';
import RanksTableCard from '../components/RanksTableCard';
import ProfileTrust from '../components/ProfileTrust';
import ReviewSignals from '../components/ReviewSignals';
import TrustContextBar from '../components/TrustContextBar';
import ActivityHeatmap from '../components/ActivityHeatmap';
import AccountCard from '../components/AccountCard';
import PlayerReviewModal from '../components/PlayerReviewModal';
import InventoryTab from '../components/InventoryTab';
import { evaluatePlayerFlags } from '../lib/playerFlags';
import { saveRecentSearch } from '../lib/recentSearches';
import { panelMotion } from '../lib/panelMotion';
import { PlayerMatchTable, mapName } from '../components/MatchCard';
import { Action, Field } from '../components/ui';
import SectionTabs from '../components/SectionTabs';
import { getMapThumbnail as getMapImage } from '../lib/mapImages';
import { LoadError, PageSkeleton } from '../components/LoadingStates';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { 
  Activity, Shield, MapPin, Heart, Award, Map as MapIcon,
  ShieldAlert, RefreshCw, ArrowUpRight, Sparkles, Brain, CheckCircle2,
  GitCompareArrows, ThumbsUp, ThumbsDown, Share2
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { cn } from '../lib/utils';
import { getPremierColor } from '../lib/ranks';
import { 
  SectionHeader, RatingBadge, AvatarWithBadge, StatusBadge, MemberBadge
} from '../components/Tactical';

import { MIN_PROFILE_MATCHES, profileAverage, profileMetricEntries, profileMetrics, profileSampleLabel } from '../lib/profileSample';
import { EncountersSection } from '../components/Profile/EncountersSection';
import { getRelativeTime } from '../components/Profile/ProfileWidgets';
import { createIdempotencyKey, fetchCachedJson, getCachedJson, invalidateApiCache } from '../lib/apiCache';
import { useRatedToast } from '../components/ToastProvider';
import { exportProfileShareCard } from '../lib/shareCard';

export default function PlayerProfile() {
  const { steamId } = useParams();
  const navigate_toast = useRatedToast();
  const initialCache = steamId && steamId !== 'undefined' && steamId !== 'null'
    ? getCachedJson<any>(`/api/player/${encodeURIComponent(steamId)}`)
    : undefined;
  const [profile, setProfile] = useState<any>(initialCache?.profile ?? null);
  const [user, setUser] = useState<any>(initialCache?.user ?? null);
  const [matches, setMatches] = useState<any[]>(initialCache?.matches || []);
  const [encounters, setEncounters] = useState<any[]>(initialCache?.encounters || []);
  const [encounterPage, setEncounterPage] = useState(1);
  const [encounterSearch, setEncounterSearch] = useState('');
  const encounterQuery = encounterSearch.trim().toLowerCase();
  const matchingEncounters = encounters.filter(encounter =>
    [encounter.name, encounter.steamId].some(value => value?.toLowerCase().includes(encounterQuery)));
  const encounterPages = Math.max(1, Math.ceil(matchingEncounters.length / 12));
  const visibleEncounterPage = Math.min(encounterPage, encounterPages);
  const [social, setSocial] = useState<any>(initialCache?.social ?? null);
  const [vote, setVote] = useState<{
    steamId: string; pending?: boolean; message?: string;
    trust?: { score: number | null; total: number; positive: number };
  }>();
  const [reviewModal, setReviewModal] = useState<'POSITIVE' | 'NEGATIVE' | null>(null);
  const [storedStatus, setStoredStatus] = useState<'loading' | 'unavailable' | null>(null);
  const completedProfile = useRef<string | null>(null);
  const activeProfile = useRef(steamId);
  activeProfile.current = steamId;
  const [loading, setLoading] = useState(!initialCache?.profile);
  const [section, setSection] = useSearchParams();
  const requestedTab = section.get('tab')?.toUpperCase();
  const activeTab = requestedTab && ['MATCHES', 'INVENTORY', 'COMMUNITY'].includes(requestedTab) ? requestedTab : 'OVERVIEW';
  function updateSection(values: Record<string, string>) {
    const next = new URLSearchParams(section);
    for (const [key, value] of Object.entries(values)) {
      if (value === 'ALL' || value === 'OVERVIEW') next.delete(key);
      else next.set(key, value);
    }
    setSection(next);
  }
  const setActiveTab = (tab: string) => updateSection({ tab: tab === 'OVERVIEW' ? tab : tab.toLowerCase() });
  const matchFilter = section.get('result') || 'ALL';
  const mapFilter = section.get('map') || 'ALL';
  const modeFilter = section.get('mode') || 'ALL';
  const historyParams = new URLSearchParams(section);
  historyParams.set('tab', 'matches');
  const historyPath = `/player/${encodeURIComponent(steamId || '')}?${historyParams}`;
  const [syncing, setSyncing] = useState(false);
  const [submitCode, setSubmitCode] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sampleWindow, setSampleWindow] = useState<CareerSampleWindow>(90);
  const shouldReduceMotion = useReducedMotion();
  const [scoutReport, setScoutReport] = useState<{
    source: CoachSource;
    model?: string;
    playstyle: string;
    headline: string;
    summary: string;
    strengths: string[];
    focusAreas: string[];
    weeklyDrills?: WeeklyDrill[];
    dataQuality?: CoachSampleQuality;
  } | null>(null);
  const [scoutLoading, setScoutLoading] = useState(false);
  const [scoutError, setScoutError] = useState<string | null>(null);

  useEffect(() => {
    setScoutReport(null);
    setScoutError(null);
  }, [steamId]);

  const runAiScout = async () => {
    if (!steamId || scoutLoading) return;
    setScoutLoading(true);
    setScoutError(null);
    try {
      const res = await fetch(`/api/player/${encodeURIComponent(steamId)}/ai-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'Failed to generate AI scouting report');
      }
      const data = await res.json();
      setScoutReport(data);
    } catch (e: any) {
      setScoutError(e?.message || 'Unable to run AI Scouting Report right now.');
    } finally {
      setScoutLoading(false);
    }
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitCode || isSubmitting || !steamId) return;
    
    const code = submitCode.trim();
    if (!code.startsWith('CSGO-')) {
       setImportMessage("Enter a share code starting with CSGO-.");
       return;
    }

    setIsSubmitting(true);
    setImportMessage('');
    try {
      const res = await fetch('/api/match/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': createIdempotencyKey(),
        },
        body: JSON.stringify({ shareCode: code, steamId })
      });
      if (res.ok) {
        setSubmitCode('');
        setImportMessage('Match queued for analysis. Check its status in the history.');
        invalidateApiCache(`/api/player/${encodeURIComponent(steamId)}`);
        void fetchData(true, true);
      } else {
        const error = await res.json().catch(() => null);
        setImportMessage(res.status === 401 || res.status === 403 ? 'Sign in with the Steam account that owns this profile.' : error?.error || 'Match submission failed. Please try again.');
      }
    } catch {
      setImportMessage('Could not connect. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSync = async () => {
    if (syncing || !steamId) return;
    setSyncing(true);
    const playerUrl = `/api/player/${encodeURIComponent(steamId)}`;
    invalidateApiCache(playerUrl);
    try {
      const res = await fetch(`${playerUrl}/refresh`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || 'Could not refresh profile right now.');
      }
      navigate_toast.showToast({ message: 'Profile refresh queued', tone: 'info' });
      // Refresh the page data after a short delay to let the sync start
      setTimeout(() => {
        invalidateApiCache(playerUrl);
        fetchCachedJson<any>(playerUrl, { force: true, signal: AbortSignal.timeout(45000) })
          .then(data => {
            if (data && data.profile) {
              setProfile(data.profile);
              setUser(data.user);
              setMatches(data.matches || []);
              setEncounters(data.encounters || []);
              setSocial(data.social || {});
            }
            setLoading(false);
          })
          .catch(err => {
            console.error("[Profile] Sync refresh failed:", err);
            setLoading(false);
          });
      }, 2000);
    } catch (e: any) {
      console.error("Sync error:", e);
      navigate_toast.showToast({
        message: e?.message || 'Could not refresh profile right now.',
        tone: 'warn',
      });
    } finally {
      setTimeout(() => setSyncing(false), 3000);
    }
  };

  const fetchData = async (silent = false, force = false) => {
    if (!steamId) return;
    const playerUrl = `/api/player/${encodeURIComponent(steamId)}`;
    const cached = !force ? getCachedJson<any>(playerUrl) : undefined;
    if (cached && cached.profile) {
      completedProfile.current = steamId;
      setStoredStatus(null);
      setProfile(cached.profile);
      setUser(cached.user);
      setMatches(cached.matches || []);
      setEncounters(cached.encounters || []);
      setSocial(cached.social || {});
      if (!silent && activeProfile.current === steamId) setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    let fullFailed = false;
    let storedShown = false;
    let storedRequest: Promise<void> | undefined;
    if (!silent && completedProfile.current !== steamId && /^\d{17}$/.test(steamId)) {
      storedRequest = fetchCachedJson<any>(`${playerUrl}?view=stored`, { signal: AbortSignal.timeout(45000) })
        .then(saved => {
          if (!saved?.profile || activeProfile.current !== steamId || completedProfile.current === steamId) return;
          storedShown = true;
          setStoredStatus(fullFailed ? 'unavailable' : 'loading');
          setProfile(saved.profile);
          setUser(saved.user);
          setMatches(saved.matches || []);
          setEncounters([]);
          setSocial({});
          setLoading(false);
        })
        .catch(() => {});
    }
    
    try {
      const data = await fetchCachedJson<any>(playerUrl, {
        force,
        signal: AbortSignal.timeout(45000),
      });
      if (data?.profile && activeProfile.current === steamId) {
        completedProfile.current = steamId;
        setStoredStatus(null);
        setProfile(data.profile);
        setUser(data.user);
        setMatches(data.matches || []);
        setEncounters(data.encounters || []);
        setSocial(data.social || {});
      }
    } catch (err) {
      fullFailed = true;
      await storedRequest;
      if (activeProfile.current === steamId && storedShown) setStoredStatus('unavailable');
      console.error("[Profile] Fetch failed:", err);
    } finally {
      if (!silent && activeProfile.current === steamId) setLoading(false);
    }
  };

  useEffect(() => {
    if (!steamId || steamId === 'undefined' || steamId === 'null') {
      setLoading(false);
      return;
    }
    completedProfile.current = null;
    setStoredStatus(null);
    setProfile(null);
    setEncounterPage(1);
    setEncounterSearch('');
    void fetchData();
  }, [steamId]);

  // Discover background imports even when this page has not seen a pending match yet.
  const hasSyncingMatches = matches.some((m: any) => m.status === 'SYNCING');
  useEffect(() => {
    if (!steamId) return;
    let stopped = false, refreshing = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      if (stopped || refreshing || document.visibilityState !== 'visible') return;
      refreshing = true;
      try { await fetchData(true, true); } finally { refreshing = false; }
    };
    const poll = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(poll, hasSyncingMatches ? 10000 : 60000);
    };
    const onFocus = () => { void refresh(); };
    timer = setTimeout(poll, hasSyncingMatches ? 10000 : 60000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { stopped = true; clearTimeout(timer); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [hasSyncingMatches, steamId]);


  const availableModes = [...new Set<string>(matches.flatMap(match => {
    const mode = match.gameMode || match.game_mode;
    return typeof mode === 'string' && mode.trim() ? [mode.trim().toLowerCase()] : [];
  }))].sort();
  const availableMaps = useMemo(() => {
    const maps = new Set<string>();
    matches.forEach(m => { if (m.map && !m.map.includes('Parsing') && m.result !== 'TBD') maps.add(m.map); });
    return Array.from(maps).sort();
  }, [matches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m: any) => {
      if (matchFilter !== 'ALL' && m.result !== matchFilter) return false;
      if (mapFilter !== 'ALL' && m.map !== mapFilter) return false;
      if (modeFilter !== 'ALL' && String(m.gameMode || m.game_mode || '').trim().toLowerCase() !== modeFilter) return false;
      return true;
    });
  }, [matches, matchFilter, mapFilter, modeFilter]);

  const internalMatches = useMemo(
    () => matches.filter((m: any) => m.source === 'INTERNAL'),
    [matches],
  );
  const analyzedMatches = internalMatches.length;

  const sampledMatches = useMemo(() => {
    return filteredMatches
      .filter((m: any) => m.source === 'INTERNAL')
      .sort((left: any, right: any) => (right.time ?? 0) - (left.time ?? 0))
      .slice(0, sampleWindow);
  }, [filteredMatches, sampleWindow]);

   const baseStats = user?.stats || {};
   const stats = useMemo(() => {
     // Apenas partidas com dados forenses reais
     const validMatches = filteredMatches.filter((m: any) => 
        m.source === 'INTERNAL' || (m.adr && Number(m.adr) > 0)
     );
     
     // 1. Dados Recentes (Janela de 30) para o Dashboard
     const targetMatches = validMatches.slice(0, 30);
     
     // 2. Acumulados Globais (Highlights e Core)
     let totalK = 0, totalD = 0;
     let sumAdr = 0, sumRating = 0, sumHs = 0, sumKast = 0;
     let sumTtd = 0, sumReaction = 0, sumChp = 0, sumPreaim = 0;
     let countAdr = 0, countRating = 0, countHs = 0, countKast = 0;
     let countTtd = 0, countReaction = 0, countChp = 0, countPreaim = 0;
     let totalWallbang = 0, totalSmoke = 0;
     
     let multiKills = { k3: 0, k4: 0, k5: 0 };
     let clutches = { v1: 0, v2: 0, v3: 0, v4: 0, v5: 0 };
     const mapData: Record<string, { wins: number, losses: number, ties: number, rating: number, count: number }> = {};
     const weaponAgg: Record<string, { kills: number, headshots: number, damage: number }> = {};
     let utilityDamage = 0, heDamage = 0, molotovDamage = 0, enemiesFlashed = 0, flashDuration = 0, utilityMatches = 0;

     filteredMatches.forEach((m: any) => {
        if (m.multiKills) {
           multiKills.k3 += (m.multiKills.k3 || 0);
           multiKills.k4 += (m.multiKills.k4 || 0);
           multiKills.k5 += (m.multiKills.k5 || 0);
        }
        if (m.clutches) {
           clutches.v1 += (m.clutches.v1 || 0);
           clutches.v2 += (m.clutches.v2 || 0);
           clutches.v3 += (m.clutches.v3 || 0);
           clutches.v4 += (m.clutches.v4 || 0);
           clutches.v5 += (m.clutches.v5 || 0);
        } else if (m.v1Clutches) {
           clutches.v1 += Number(m.v1Clutches);
        }
        totalWallbang += Number(m.wallbangKills || 0);
        totalSmoke += Number(m.smokeKills || 0);

        let matchHeDmg = 0;
        let matchMoloDmg = 0;
        if (m.weaponStats && typeof m.weaponStats === 'object') {
          Object.entries(m.weaponStats).forEach(([rawName, ws]: [string, any]) => {
            const name = rawName.replace(/^weapon_/, '');
            if (!name || name === 'world' || name === 'worldent') return;
            const kills = Number(ws?.kills || 0);
            const headshots = Number(ws?.headshots || 0);
            const damage = Number(ws?.damage || 0);
            if (!weaponAgg[name]) weaponAgg[name] = { kills: 0, headshots: 0, damage: 0 };
            weaponAgg[name].kills += kills;
            weaponAgg[name].headshots += headshots;
            weaponAgg[name].damage += damage;
            if (name === 'hegrenade') matchHeDmg += damage;
            if (name === 'inferno' || name === 'molotov' || name === 'incgrenade') matchMoloDmg += damage;
          });
        }
        heDamage += matchHeDmg;
        molotovDamage += matchMoloDmg;
        if (m.utilityStats) {
          utilityMatches++;
          utilityDamage += Number(m.utilityStats.utilityDamage || (matchHeDmg + matchMoloDmg));
          enemiesFlashed += Number(m.utilityStats.enemiesFlashed || 0);
          flashDuration += Number(m.utilityStats.flashDuration || 0);
        } else {
          utilityDamage += (matchHeDmg + matchMoloDmg);
        }

        // Médias (Apenas de partidas válidas)
        if (m.adr && Number(m.adr) > 0) { sumAdr += Number(m.adr); countAdr++; }
        if (m.rating && Number(m.rating) > 0) { sumRating += Number(m.rating); countRating++; }
        if (m.kast && Number(m.kast) > 0) { sumKast += Number(m.kast); countKast++; }
        if (m.ttd && Number(m.ttd) > 0) { sumTtd += Number(m.ttd); countTtd++; }
        if (m.reaction && Number(m.reaction) > 0) { sumReaction += Number(m.reaction); countReaction++; }
        if (m.chp != null && Number.isFinite(Number(m.chp)) && Number(m.chp) >= 0) { sumChp += Number(m.chp); countChp++; }
        if (m.preaim != null && Number.isFinite(Number(m.preaim)) && Number(m.preaim) >= 0) { sumPreaim += Number(m.preaim); countPreaim++; }
        
        const hsVal = typeof m.hs === 'string' ? parseFloat(m.hs.replace('%', '')) : Number(m.hsPercent || m.hs_percent || 0);
        if (!isNaN(hsVal) && hsVal > 0) { sumHs += hsVal; countHs++; }

        totalK += Number(m.kills || 0);
        totalD += Number(m.deaths || 0);

        // Map Stats
        if (m.map && m.result !== 'TBD') {
           if (!mapData[m.map]) mapData[m.map] = { wins: 0, losses: 0, ties: 0, rating: 0, count: 0 };
           if (m.result === 'WIN') mapData[m.map].wins++;
           else if (m.result === 'LOSS') mapData[m.map].losses++;
           else if (m.result === 'TIE') mapData[m.map].ties++;
           
           if (m.source === 'INTERNAL' && typeof m.rating === 'number' && Number.isFinite(m.rating) && m.rating > 0) {
              mapData[m.map].rating += m.rating;
              mapData[m.map].count++;
           }
        }
     });

     // Recent stats specifically for the dashboard (first 30 valid)
     let recentSumAdr = 0, recentSumKast = 0, recentSumRating = 0, recentCount = 0;
     targetMatches.forEach(m => {
        if (m.adr > 0) { recentSumAdr += m.adr; recentSumRating += m.rating; recentSumKast += m.kast; recentCount++; }
     });

     const hasAnyMk = multiKills.k3 + multiKills.k4 + multiKills.k5 > 0;
     const hasAnyClutch = clutches.v1 + clutches.v2 + clutches.v3 + clutches.v4 + clutches.v5 > 0;
     const confirmed = filteredMatches.filter(hasConfirmedResult);
     const winsCount = confirmed.filter(m => m.result === 'WIN').length;
     const lossesCount = confirmed.filter(m => m.result === 'LOSS').length;
     const tiesCount = confirmed.filter(m => m.result === 'TIE').length;

     return {
        ...baseStats,
        kd: totalD > 0 ? (totalK / totalD) : baseStats.kd,
        adr: countAdr > 0 ? (sumAdr / countAdr) : (baseStats.adr || 0),
        rating: countRating > 0 ? (sumRating / countRating) : (baseStats.rating || 0),
        kast: countKast > 0 ? (sumKast / countKast) : (baseStats.kast || 0),
        hsPercent: countHs > 0 ? (sumHs / countHs) : (baseStats.hsPercent || 0),
        ttd: countTtd > 0 ? (sumTtd / countTtd) : null,
        reaction: countReaction > 0 ? (sumReaction / countReaction) : null,
        chp: countChp > 0 ? (sumChp / countChp) : null,
        preaim: countPreaim > 0 ? (sumPreaim / countPreaim) : null,
        wallbang: totalK > 0 && totalWallbang > 0 ? (totalWallbang / totalK) * 100 : (baseStats.wallbang || 0),
        smoke: totalK > 0 && totalSmoke > 0 ? (totalSmoke / totalK) * 100 : (baseStats.smoke || 0),
        
        // Dados para o Dashboard (Janela de 30)
        recent: {
           adr: recentCount > 0 ? (recentSumAdr / recentCount) : 0,
           rating: recentCount > 0 ? (recentSumRating / recentCount) : 0,
           kast: recentCount > 0 ? (recentSumKast / recentCount) : 0,
           count: targetMatches.length
        },

        multiKills: hasAnyMk ? multiKills : (baseStats.multiKills || multiKills),
        clutches: hasAnyClutch ? clutches : (baseStats.clutches || clutches),
        weapons: Object.entries(weaponAgg)
          .filter(([, w]) => w.kills > 0 || w.damage > 0)
          .map(([name, w]) => ({
            name,
            kills: w.kills,
            headshots: w.headshots,
            damage: w.damage,
            hsPercent: w.kills > 0 ? Math.round((w.headshots / w.kills) * 100) : 0,
            isUtility: ['hegrenade', 'inferno', 'molotov', 'incgrenade', 'flashbang', 'smokegrenade', 'decoy'].includes(name),
          }))
          .sort((a, b) => (b.kills - a.kills) || (b.damage - a.damage)),
        utility: {
          totalDamage: utilityDamage,
          heDamage,
          molotovDamage,
          enemiesFlashed,
          flashDuration: Math.round(flashDuration * 10) / 10,
          avgDamage: validMatches.length > 0 ? Math.round(utilityDamage / validMatches.length) : 0,
          hasFlashTelemetry: utilityMatches > 0,
        },
        totalMatches: filteredMatches.length,
        totalWins: winsCount,
        totalLosses: lossesCount,
        totalTies: tiesCount,
        winRate: confirmed.length > 0 ? (winsCount / confirmed.length) * 100 : null,
        recentForm: confirmed.slice(0, 10).map((m: any) => m.result === 'WIN' ? 1 : m.result === 'TIE' ? 2 : 0),
        mapStats: Object.entries(mapData).map(([map, d]) => ({
           map,
           wins: d.wins,
           losses: d.losses,
           ties: d.ties,
           ratingCount: d.count,
           avgRating: d.count > 0 ? d.rating / d.count : 0
        })).sort((a,b) => b.avgRating - a.avgRating)
     };
   }, [filteredMatches, baseStats]);

  const trustSampleCount = useMemo(() => Math.max(...profileMetrics.slice(0, 4)
    .map(metric => profileMetricEntries(matches, metric).length)), [matches]);
  const avatarRating = useMemo(() => {
    const metric = profileMetrics.find(metric => metric.label === 'Rating');
    return metric ? profileAverage(profileMetricEntries(filteredMatches, metric).map(entry => entry.value)) : null;
  }, [filteredMatches]);

  const flagSummary = useMemo(
    () =>
      evaluatePlayerFlags({
        accountStatus: user?.forensic?.accountStatus,
        vacBanned: Boolean(user?.forensic?.vacBanned ?? profile?.vacBanned),
        gameBans: Number(user?.forensic?.gameBans ?? profile?.gameBans ?? 0),
        economyBan: user?.forensic?.economyBan ?? profile?.economyBan,
        faceitBans: user?.forensic?.faceitBans,
        steamLevel: profile?.player_level ?? null,
        isRegistered: Boolean(user?.isRegistered),
        statisticalSample: trustSampleCount,
        analyzedMatches,
        reviewReport: user?.forensic?.reviewSignals,
        averages: {
          ttd: stats.ttd,
          reaction: stats.reaction,
          preaim: stats.preaim,
          wallbangPct: stats.wallbang,
          smokePct: stats.smoke,
        },
        behavioralAnomalies: social?.behavioral?.anomalies ?? user?.forensic?.behavioralAnomalies,
        avgTeamDamage: Number(user?.stats?.avgTeamDamage ?? stats.avgTeamDamage ?? 0),
        toxicMessagesTotal: Number(user?.stats?.toxicMessagesTotal ?? stats.toxicMessagesTotal ?? 0),
      }),
    [
      user?.forensic?.accountStatus,
      user?.forensic?.vacBanned,
      user?.forensic?.gameBans,
      user?.forensic?.economyBan,
      user?.forensic?.faceitBans,
      user?.forensic?.reviewSignals,
      user?.forensic?.behavioralAnomalies,
      user?.isRegistered,
      user?.stats?.avgTeamDamage,
      user?.stats?.toxicMessagesTotal,
      profile?.vacBanned,
      profile?.gameBans,
      profile?.economyBan,
      profile?.player_level,
      trustSampleCount,
      analyzedMatches,
      stats.ttd,
      stats.reaction,
      stats.preaim,
      stats.wallbang,
      stats.smoke,
      stats.avgTeamDamage,
      stats.toxicMessagesTotal,
      social?.behavioral?.anomalies,
    ],
  );

  const heroKpis = useMemo(() => {
    const readMetric = (label: string) => {
      const metric = profileMetrics.find(item => item.label === label);
      if (!metric) return { value: null, count: 0 };
      const values = profileMetricEntries(filteredMatches, metric).map(entry => entry.value);
      return { value: profileAverage(values), count: values.length };
    };
    return {
      kd: readMetric('K/D ratio'),
      adr: readMetric('ADR'),
      kast: readMetric('KAST'),
    };
  }, [filteredMatches]);

  useEffect(() => {
    if (!profile?.steamid || !profile?.personaname) return;
    const gameInfo = profile?.gameextrainfo;
    const persona = Number(profile?.personastate ?? 0);
    const faceitObj = profile?.faceit ?? user?.faceit;
    const faceitElo = Number(faceitObj?.elo ?? 0) || null;
    const faceitLevel = Number(faceitObj?.level ?? 0) || null;
    const premierRaw = Number(user?.premierRating ?? user?.stats?.premier ?? 0);
    const premier = premierRaw > 100 ? premierRaw : null;
    saveRecentSearch({
      steamId: String(profile.steamid),
      name: String(profile.personaname),
      avatar: profile.avatarfull || profile.avatar || null,
      status: gameInfo ? `Playing ${gameInfo}` : persona > 0 ? 'Online' : 'Offline',
      statusTone: gameInfo ? 'ingame' : persona > 0 ? 'online' : 'offline',
      premierRating: premier,
      faceitElo,
      faceitLevel,
      registered: Boolean(user?.isRegistered),
    });
  }, [profile?.steamid, profile?.personaname, profile?.avatarfull, profile?.gameextrainfo, profile?.personastate, profile?.faceit, user?.premierRating, user?.stats?.premier, user?.faceit, user?.isRegistered]);

  if (loading) return <PageSkeleton kind="player" />;
  if (!profile) return <LoadError title="Player profile unavailable" onRetry={() => void fetchData(false, true)} />;

  const isRegistered = Boolean(user?.isRegistered);
  const accountStatus = user?.forensic?.accountStatus;
  const playerId = String(profile.steamid);
  const compareHref = `/compare?a=${encodeURIComponent(playerId)}`;
  const currentVote = vote?.steamId === playerId ? vote : undefined;
  const trust = currentVote?.trust ?? social?.trust;

  async function submitTrustVote(type: 'POSITIVE' | 'NEGATIVE', matchId?: string, tags?: string[]) {
    if (currentVote?.pending) return;
    const prevTrust = trust;
    // #2 Optimistic update: reflect the vote immediately before network round-trip
    const optimisticTotal = (prevTrust?.total ?? 0) + 1;
    const optimisticPositive = (prevTrust?.positive ?? 0) + (type === 'POSITIVE' ? 1 : 0);
    const optimisticScore = Math.round(((optimisticPositive + 3) / (optimisticTotal + 6)) * 100);
    setVote({
      steamId: playerId,
      pending: true,
      trust: { score: optimisticScore, positive: optimisticPositive, total: optimisticTotal },
    });
    try {
      const response = await fetch('/api/player/' + encodeURIComponent(playerId) + '/vote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': createIdempotencyKey(),
        },
        body: JSON.stringify({ type, matchId, tags }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in with Steam to vote.' : payload?.error || 'Unable to save your vote.');
      setVote({ steamId: playerId, trust: payload.trust, message: 'Vote recorded.' });
      navigate_toast.showToast({
        message: type === 'POSITIVE' ? '+REP recorded' : '-REP recorded',
        tone: 'good',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to save your vote.';
      setVote({ steamId: playerId, trust: prevTrust, message: msg });
      navigate_toast.showToast({ message: msg, tone: 'warn' });
    }
  }

  // Last seen from most recent match
  const lastSeenTime = filteredMatches.length > 0 ? new Date((filteredMatches[0]?.time || 0) * 1000) : null;
  const lastSeenText = lastSeenTime ? getRelativeTime(lastSeenTime) : 'Unknown';
  const bannerMap = matches.find(match => getMapImage(match.map))?.map;
  const bannerImage = bannerMap ? getMapImage(bannerMap) : undefined;
  const outcomeCount = stats.totalWins + stats.totalLosses + stats.totalTies;

  const mapSkillRatings = user?.msrByMap?.length > 0 && (
      <section aria-label="Map skill ratings" className="rated-glow-card rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4">
        <div className="mb-3">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--rg-text-3)] uppercase">Skill Breakdown</span>
          <h2 className="text-base font-bold text-[var(--rg-text)]" title="Estimated per-map skill rating based on performance across analyzed matches">Per-Map Skill Rating (MSR)</h2>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {user.msrByMap.map((item: any) => (
            <div key={item.map} className="flex items-center justify-between rounded-lg border border-[var(--rg-border)] bg-[var(--rg-bg)]/60 px-3.5 py-2.5">
              <div>
                <span className="block text-sm font-semibold text-[var(--rg-text)]">{mapName(item.map)}</span>
                <span className="font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">{item.matchCount} matches</span>
              </div>
              <span className="font-display text-xl font-black text-[var(--rg-accent)] tabular-nums">{item.matchCount >= MIN_PROFILE_MATCHES && Number.isFinite(item.msr) ? Math.round(item.msr) : profileSampleLabel(item.matchCount ?? 0)}</span>
            </div>
          ))}
        </div>
      </section>
  );

  return (
    <div className="bg-transparent min-h-screen text-white pb-40">
      
      <div className="profile-shell">
        <header className="profile-banner profile-banner-map relative">
          {bannerImage && (
            <img
              src={bannerImage}
              alt=""
              decoding="async"
              className="profile-banner-art"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              background:
                'radial-gradient(ellipse 55% 85% at 0% 0%, color-mix(in srgb, var(--rg-accent) 11%, transparent), transparent 65%), linear-gradient(95deg, color-mix(in srgb, var(--rg-n-950) 94%, transparent) 12%, color-mix(in srgb, var(--rg-n-900) 80%, transparent) 52%, color-mix(in srgb, var(--rg-n-950) 68%, transparent) 100%), linear-gradient(0deg, color-mix(in srgb, var(--rg-n-950) 90%, transparent) 0%, transparent 62%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-accent/65 via-accent/20 to-transparent"
          />

          <div className="relative z-10 flex w-full flex-col gap-5 sm:p-1.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <div className="shrink-0 rounded-xl p-0.5 ring-1 ring-white/15 bg-[color-mix(in_srgb,var(--rg-n-950)_70%,transparent)]">
                  <AvatarWithBadge src={profile.avatarfull} name={profile.personaname} registered={isRegistered} rating={avatarRating ?? undefined} size={72} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="min-w-0 [overflow-wrap:anywhere] font-display text-[clamp(1.5rem,1rem+2vw,2.5rem)] font-bold leading-tight tracking-tight normal-case text-[var(--rg-text)]">{profile.personaname}</h1>
                    {isRegistered && <MemberBadge memberSince={user?.createdAt || user?.created_at} />}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--rg-text-2)]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-white/90">
                      {isRegistered && <span className="rated-live-dot text-success" aria-hidden="true" />}
                      {isRegistered ? 'Tracking active' : 'Public profile'}
                    </span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span className="font-mono text-[11px] tabular-nums">Steam lvl {profile.player_level || 0}</span>
                    {matches.length > 0 && (
                      <>
                        <span aria-hidden="true" className="text-white/25">·</span>
                        <span className="font-mono text-[11px]">Last match {lastSeenText.toLowerCase()}</span>
                      </>
                    )}
                    {bannerMap && (
                      <>
                        <span aria-hidden="true" className="hidden text-white/25 sm:inline">·</span>
                        <span className="hidden items-center gap-1 font-mono text-[11px] capitalize text-white/75 sm:inline-flex">
                          <MapPin size={12} className="text-accent" aria-hidden="true" />
                          {mapName(bannerMap)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {user?.premierRating > 0 && <RatingBadge rating={user.premierRating} />}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const mode = await exportProfileShareCard({
                        name: profile.name || steamId || 'Player',
                        steamId: String(steamId || ''),
                        premierRating: user?.premierRating || null,
                        faceitLevel: profile?.faceit?.level ?? null,
                        faceitElo: profile?.faceit?.elo ?? null,
                        kd: heroKpis.kd.value,
                        adr: heroKpis.adr.value,
                        hsPercent: (() => {
                          const vals = matches
                            .map((m: any) => Number(m?.hsPercent ?? m?.hs_percent))
                            .filter((v: number) => Number.isFinite(v) && v >= 0);
                          return vals.length > 0 ? vals.reduce((a: number, b: number) => a + b, 0) / vals.length : null;
                        })(),
                        winRate: outcomeCount > 0 ? (100 * stats.totalWins) / outcomeCount : null,
                        kast: heroKpis.kast.value,
                        wins: stats.totalWins,
                        losses: stats.totalLosses,
                        matchesCount: matches.length,
                        topMap: bannerMap ? mapName(bannerMap) : null,
                        mapImageUrl: bannerImage || null,
                        recentForm: matches
                          .filter((m: any) => m?.result === 'WIN' || m?.result === 'LOSS' || m?.result === 'TIE')
                          .slice(0, 5)
                          .map((m: any) => (m.result === 'WIN' ? 'W' : m.result === 'LOSS' ? 'L' : 'T')),
                      });
                      navigate_toast.showToast({
                        message: mode === 'copied' ? 'Share Card copied — paste into Discord!' : 'Share Card PNG downloaded!',
                        tone: 'good',
                      });
                    } catch {
                      navigate_toast.showToast({ message: 'Could not export Share Card.', tone: 'warn' });
                    }
                  }}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)]/80 px-3 font-mono text-xs font-semibold text-[var(--rg-text)] transition-[border-color,color,background-color] duration-150 ease-out hover:border-[var(--rg-accent)]/50 hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                >
                  <Share2 size={14} aria-hidden="true" />
                  Share
                </button>
                <Link
                  to={compareHref}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)]/80 px-3 font-mono text-xs font-semibold text-[var(--rg-text)] transition-[border-color,color,background-color] duration-150 ease-out hover:border-[var(--rg-accent)]/50 hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                >
                  <GitCompareArrows size={14} aria-hidden="true" />
                  Compare
                </Link>
                <Action label="Refresh profile" onClick={handleSync} isLoading={syncing} icon={<RefreshCw size={15}/>} variant="secondary"/>
              </div>
            </div>

                    {storedStatus && <p role="status" className="rounded-lg border border-[var(--rg-border)] bg-[var(--rg-bg)] px-3 py-2 text-sm text-[var(--rg-text-2)]">
                      {storedStatus === 'loading' ? 'Showing saved data. Loading more details…' : 'Showing saved data. Live details are unavailable.'}
                    </p>}

            <dl
              aria-label="Headline player statistics"
              className="grid grid-cols-2 gap-2 border-t border-[var(--rg-border)] pt-4 md:grid-cols-5"
            >
              <div className="rounded-lg border border-white/10 bg-[color-mix(in_srgb,var(--rg-n-950)_74%,transparent)] px-3.5 py-2.5 backdrop-blur-sm transition-[border-color,background-color] duration-150 ease-out hover:border-accent/35">
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">Premier</dt>
                <dd
                  className="mt-1 font-display text-2xl font-black leading-none tabular-nums text-white"
                  style={user?.premierRating > 0 ? { color: getPremierColor(user.premierRating) } : undefined}
                >
                  {user?.premierRating > 0 ? user.premierRating.toLocaleString() : '—'}
                </dd>
                <p className="mt-1 font-mono text-[11px] text-[var(--rg-text-2)]">
                  {user?.premierRating > 0 ? 'CS2 Season rating' : 'No Premier rating'}
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[color-mix(in_srgb,var(--rg-n-950)_74%,transparent)] px-3.5 py-2.5 backdrop-blur-sm transition-[border-color,background-color] duration-150 ease-out hover:border-accent/35">
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">Win rate</dt>
                <dd className={cn(
                  'mt-1 font-display text-2xl font-black leading-none tabular-nums',
                  outcomeCount < MIN_PROFILE_MATCHES
                    ? 'text-white'
                    : (stats.totalWins / outcomeCount) >= 0.5
                      ? 'text-success'
                      : 'text-danger'
                )}>
                  {outcomeCount < MIN_PROFILE_MATCHES
                    ? '—'
                    : `${(stats.totalWins / outcomeCount) >= 0.5 ? '▲ ' : '▼ '}${((100 * stats.totalWins) / outcomeCount).toFixed(0)}%`}
                </dd>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                  {outcomeCount < MIN_PROFILE_MATCHES
                    ? `${outcomeCount}/${MIN_PROFILE_MATCHES} matches`
                    : `${stats.totalWins}W · ${stats.totalLosses}L${stats.totalTies > 0 ? ` · ${stats.totalTies}D` : ''}`}
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[color-mix(in_srgb,var(--rg-n-950)_74%,transparent)] px-3.5 py-2.5 backdrop-blur-sm transition-[border-color,background-color] duration-150 ease-out hover:border-accent/35">
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">K/D</dt>
                <dd className="mt-1 font-display text-2xl font-black leading-none tabular-nums text-white">
                  {heroKpis.kd.value !== null ? heroKpis.kd.value.toFixed(2) : '—'}
                </dd>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                  {heroKpis.kd.value !== null ? `${heroKpis.kd.count} verified` : `${heroKpis.kd.count}/${MIN_PROFILE_MATCHES} matches`}
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[color-mix(in_srgb,var(--rg-n-950)_74%,transparent)] px-3.5 py-2.5 backdrop-blur-sm transition-[border-color,background-color] duration-150 ease-out hover:border-accent/35">
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">ADR</dt>
                <dd className="mt-1 font-display text-2xl font-black leading-none tabular-nums text-white">
                  {heroKpis.adr.value !== null ? heroKpis.adr.value.toFixed(1) : '—'}
                </dd>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                  {heroKpis.adr.value !== null ? 'Dmg / round' : `${heroKpis.adr.count}/${MIN_PROFILE_MATCHES} matches`}
                </p>
              </div>

              <div className="col-span-2 rounded-lg border border-white/10 bg-[color-mix(in_srgb,var(--rg-n-950)_74%,transparent)] px-3.5 py-2.5 backdrop-blur-sm transition-[border-color,background-color] duration-150 ease-out hover:border-accent/35 md:col-span-1">
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">KAST</dt>
                <dd className="mt-1 font-display text-2xl font-black leading-none tabular-nums text-white">
                  {heroKpis.kast.value !== null ? `${heroKpis.kast.value.toFixed(1)}%` : '—'}
                </dd>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                  {heroKpis.kast.value !== null ? 'Round impact' : `${heroKpis.kast.count}/${MIN_PROFILE_MATCHES} matches`}
                </p>
              </div>
            </dl>
          </div>
        </header>

        <SectionTabs label="Player sections" value={activeTab} onChange={setActiveTab}
          items={['Overview','Matches','Inventory','Community'].map(label=>({value:label.toUpperCase(),label}))}/>
      </div>

      <div className="mx-auto mt-5 max-w-[1320px] px-3 sm:px-6">
        <AnimatePresence mode="wait" initial={false}>
          
          {activeTab === 'OVERVIEW' && (
             <motion.div key="OVERVIEW" {...panelMotion} className="profile-overview min-w-0 space-y-4">
                <nav aria-label="On this overview" className="flex flex-wrap gap-2">
                  {[
                    ['premier-progress', 'Premier progression'],
                    ['overview-recent', 'Recent matches'],
                    ...(stats.mapStats?.length ? [['overview-maps', 'Map performance']] : []),
                  ].map(([id, label]) => (
                    <a key={id} href={'#' + id}
                      className="inline-flex min-h-11 items-center rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)] px-3 text-sm text-[var(--rg-text)] hover:border-accent focus-visible:outline-2 focus-visible:outline-accent">
                      {label}
                    </a>
                  ))}
                </nav>
                {/* ── UNIFIED TRUST + STATS OVERVIEW + ANOMALIES FRAME ── */}
                <div className="rated-glow-card relative grid min-w-0 grid-cols-1 overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-surface)] lg:grid-cols-12 lg:divide-x lg:divide-white/10">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px]"
                    style={{
                      background:
                        'linear-gradient(90deg, var(--rg-accent) 0%, color-mix(in srgb, var(--rg-accent) 45%, var(--rg-series-2)) 42%, transparent 100%)',
                    }}
                  />
                  {/* Left Rail */}
                  <div className="min-w-0 lg:col-span-4 xl:col-span-3">
                    <ProfileTrust
                      accountStatus={accountStatus}
                      total={matches.length}
                      statisticalSample={trustSampleCount}
                      analyzed={analyzedMatches}
                      reviewReport={user?.forensic?.reviewSignals}
                      flagSummary={flagSummary}
                    />
                  </div>

                  {/* Main Column */}
                  <div className="flex min-w-0 flex-col lg:col-span-8 xl:col-span-9">
                    <MechanicsOverview
                      matches={filteredMatches}
                      compareTo={compareHref}
                      sampleWindow={sampleWindow}
                      onSampleWindowChange={setSampleWindow}
                    />

                    <ReviewSignals
                      report={user?.forensic?.reviewSignals}
                      accountStatus={accountStatus}
                      flagSummary={flagSummary}
                    />

                    <TrustContextBar
                      premierRating={user?.premierRating}
                      wingmanRank={profile?.wingmanRank}
                      perMapRanks={user?.perMapRanks ?? profile?.perMapRanks}
                      faceit={profile?.faceit}
                      matches={internalMatches}
                      encounters={encounters}
                      steamLevel={profile?.player_level ?? null}
                      cs2Hours={profile?.cs2Hours ?? profile?.cs2_hours ?? null}
                      accountStatus={accountStatus}
                      isRegistered={isRegistered}
                    />
                  </div>
                </div>

                {/* ── RANKS & PREMIER PROGRESSION ── */}
                <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                  <div className="min-w-0 lg:col-span-4">
                    <RanksTableCard
                      steamId={String(profile.steamid)}
                      premierRating={user?.premierRating}
                      wingmanRank={profile?.wingmanRank}
                      faceit={profile?.faceit}
                      matches={internalMatches}
                      perMapRanks={user?.perMapRanks ?? profile?.perMapRanks}
                      mapWinLoss={user?.stats?.mapWinLoss}
                    />
                  </div>
                  <div className="min-w-0 lg:col-span-8">
                    <div id="premier-progress" className="min-w-0 scroll-mt-24"><PremierProgress matches={filteredMatches} currentRating={user?.premierRating} from={historyPath} playerSteamId={playerId} /></div>
                  </div>
                </div>

                {/* ── ACCOUNT, ACTIVITY & COMMUNITY REVIEW ── */}
                <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                  <div className="min-w-0 lg:col-span-5">
                    <AccountCard
                      profile={profile}
                      commends={
                        social
                          ? {
                              friendly: social.commends_friendly,
                              teacher: social.commends_teacher,
                              leader: social.commends_leader,
                            }
                          : null
                      }
                    />
                  </div>
                  <div className="min-w-0 lg:col-span-4">
                    <ActivityHeatmap matches={internalMatches} />
                  </div>
                  <div className="min-w-0 lg:col-span-3">
                    {/* Compact Player Review (-REP / +REP) */}
                    <section
                      aria-label="Player review"
                      className="flex h-full flex-col justify-between rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                          Player Review
                        </h2>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                          {trust?.total ? `${trust.score}% · ${trust.positive}/${trust.total}` : 'No votes yet'}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-[var(--rg-text-2)]">
                        Community feedback from Rated players who shared lobbies with this account.
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={currentVote?.pending}
                          onClick={() => setReviewModal('NEGATIVE')}
                          className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-mono text-xs font-bold uppercase tracking-wider transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          style={{
                            borderColor: 'color-mix(in srgb, var(--rg-bad) 38%, transparent)',
                            backgroundColor: 'color-mix(in srgb, var(--rg-bad) 10%, transparent)',
                            color: 'var(--rg-bad)',
                          }}
                        >
                          <ThumbsDown size={13} aria-hidden="true" />
                          -REP
                        </button>
                        <button
                          type="button"
                          disabled={currentVote?.pending}
                          onClick={() => setReviewModal('POSITIVE')}
                          className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-mono text-xs font-bold uppercase tracking-wider transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          style={{
                            borderColor: 'color-mix(in srgb, var(--rg-good) 38%, transparent)',
                            backgroundColor: 'color-mix(in srgb, var(--rg-good) 10%, transparent)',
                            color: 'var(--rg-good)',
                          }}
                        >
                          <ThumbsUp size={13} aria-hidden="true" />
                          +REP
                        </button>
                      </div>
                      {currentVote?.message && (
                        <p role="status" className="mt-2 font-mono text-[11px] text-[var(--rg-text-2)]">
                          {currentVote.message}
                        </p>
                      )}
                    </section>
                    <PlayerReviewModal
                      open={reviewModal !== null}
                      initialType={reviewModal ?? 'POSITIVE'}
                      playerName={profile.personaname || playerId}
                      sharedTeammateMatches={internalMatches.filter((m: any) =>
                        Array.isArray(social?.viewerTeammateMatchIds) &&
                        social.viewerTeammateMatchIds.includes(String(m.id))
                      )}
                      isAuthenticated={Boolean(social?.viewerSteamId)}
                      isOwnProfile={Boolean(social?.viewerSteamId && String(social.viewerSteamId) === playerId)}
                      pending={currentVote?.pending}
                      onClose={() => setReviewModal(null)}
                      onSubmit={({ type, matchId, tags }) => submitTrustVote(type, matchId, tags)}
                    />
                  </div>
                </div>

                {/* ── CAREER COMBAT BREAKDOWN ── */}
                <CareerCombatBreakdown
                  matches={sampledMatches}
                  sampleWindow={sampleWindow}
                  onSampleWindowChange={setSampleWindow}
                />

                {/* ── PREMIER MAP POOL & VETO ADVISOR ── */}
                <MapVetoAdvisor
                  matches={internalMatches}
                  onSelectMap={(mapKey) => updateSection({ tab: 'matches', map: mapKey, result: 'ALL' })}
                />

                {/* ── RECENT MATCHES ── */}
                <section id="overview-recent" aria-label="Recent matches" className="scroll-mt-24 rated-glow-card rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4">
                   <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="profile-data-heading"><Activity size={16} aria-hidden="true" />Recent matches</h2>
                      <button type="button" onClick={() => setActiveTab('MATCHES')} className="rated-interactive cursor-pointer rounded px-2 py-1 text-xs font-semibold text-[var(--rg-accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60">
                         View all matches
                      </button>
                   </div>
                   {matches.length === 0 && <p className="text-xs text-[var(--rg-text-2)]">No matches imported yet.</p>}
                   {matches.length > 0 && <PlayerMatchTable matches={matches.slice(0, 5)} from={historyPath} playerSteamId={playerId} />}
                </section>

                {/* ── ENCOUNTERS (TEAMMATES & OPPONENTS) ── */}
                <EncountersSection
                  encounters={encounters}
                  matchingEncounters={matchingEncounters}
                  encounterSearch={encounterSearch}
                  onSearchChange={(val) => { setEncounterSearch(val); setEncounterPage(1); }}
                  visibleEncounterPage={visibleEncounterPage}
                  encounterPages={encounterPages}
                  onPageChange={setEncounterPage}
                />

                {/* ── MAP PERFORMANCE STRIP ── */}
                {stats.mapStats && stats.mapStats.length > 0 && (
                  <section id="overview-maps" className="scroll-mt-24" aria-label="Map performance">
                    <h2 className="profile-data-heading mb-3"><MapIcon size={16} aria-hidden="true" />Map performance</h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {stats.mapStats.slice(0, 4).map((ms: any) => {
                        const total = ms.wins + ms.losses + ms.ties;
                        const wr = total >= MIN_PROFILE_MATCHES ? Math.round((ms.wins / total) * 100) : null;
                        return (
                          <button type="button"
                            key={ms.map}
                            onClick={() => updateSection({ tab: 'matches', map: ms.map, result: 'ALL' })}
                            aria-label={'View ' + mapName(ms.map) + ' matches'}
                            className="profile-map-tile group relative isolate cursor-pointer overflow-hidden rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4 text-left focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          >
                            {getMapImage(ms.map) && (
                              <img
                                src={getMapImage(ms.map)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="profile-map-art absolute inset-0 -z-20 h-full w-full object-cover"
                              />
                            )}
                            <div className="relative z-10 flex items-center justify-between">
                              <span className="font-display text-base font-bold uppercase tracking-wide text-[var(--rg-text)]">
                                {mapName(ms.map)}
                              </span>
                              <ArrowUpRight size={15} className="profile-map-arrow text-[var(--rg-accent)]" aria-hidden="true" />
                            </div>
                            <div className="relative z-10 mt-2.5 flex items-baseline justify-between">
                              <span className={cn('font-display font-black tabular-nums', wr === null ? 'text-base text-[var(--rg-text-3)]' : wr >= 50 ? 'text-2xl text-[var(--rg-good)]' : 'text-2xl text-[var(--rg-bad)]')}>
                                {wr === null ? `${total}/${MIN_PROFILE_MATCHES}` : `${wr >= 50 ? '▲' : '▼'} ${wr}%`} <span className="font-mono text-[11px] font-medium text-[var(--rg-text-3)]">WR</span>
                              </span>
                              <span className="font-display text-base font-bold text-[var(--rg-accent)] tabular-nums">
                                {ms.ratingCount >= MIN_PROFILE_MATCHES ? ms.avgRating.toFixed(2) : `${ms.ratingCount ?? 0}/${MIN_PROFILE_MATCHES}`} <span className="font-mono text-[11px] text-[var(--rg-text-3)]">RTG</span>
                              </span>
                            </div>
                            <span className="mt-1.5 block font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">{total} played</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
                {mapSkillRatings}

                {/* ── ANALYSIS READINESS & AI SCOUT (BELOW CORE TELEMETRY) ── */}
                <AnalysisReadiness
                  steamId={playerId}
                  report={user?.forensic?.reviewSignals}
                  onAnalyze={runAiScout}
                  isLoading={scoutLoading}
                  error={scoutError}
                  source={scoutReport?.source}
                  summary={scoutReport?.summary}
                  quality={scoutReport?.dataQuality}
                />

                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className="rated-glow-card relative overflow-hidden rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--rg-accent)]/35 bg-[var(--rg-accent)]/10 text-[var(--rg-accent)]">
                        <Brain size={17} aria-hidden="true" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold tracking-wider text-[var(--rg-accent)] uppercase">
                            AI Scouting Report
                          </span>
                          <span className="font-mono text-[11px] text-[var(--rg-text-3)]">Experimental · On-demand</span>
                          {scoutReport && (
                            <span
                              className={cn(
                                'rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase',
                                scoutReport.source === 'local-ai' || scoutReport.source === 'gemini' || scoutReport.source === 'ollama'
                                  ? 'border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/15 text-[var(--rg-accent)]'
                                  : 'border-[var(--rg-border)] bg-white/5 text-[var(--rg-text-2)]'
                              )}
                            >
                              {scoutReport.source === 'local-ai'
                                ? scoutReport.model
                                  ? `LOCAL AI (${scoutReport.model})`
                                  : 'LOCAL AI'
                                : scoutReport.source === 'gemini'
                                  ? 'GEMINI AI'
                                  : scoutReport.source === 'ollama'
                                    ? `OLLAMA (${scoutReport.model || 'LOCAL'})`
                                    : 'TACTICAL ENGINE'}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[var(--rg-text)]">
                          {scoutReport ? scoutReport.headline : 'Full Player Breakdown & Coaching'}
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={runAiScout}
                      disabled={scoutLoading}
                      className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--rg-accent)]/45 bg-[var(--rg-accent)]/15 px-3.5 text-xs font-bold text-[var(--rg-accent)] transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-[var(--rg-accent)]/25 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60"
                    >
                      {scoutLoading ? (
                        <RefreshCw size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles size={13} aria-hidden="true" />
                      )}
                      {scoutLoading ? 'Analyzing...' : scoutReport ? 'Refresh AI Scout' : 'Analyze with AI'}
                    </button>
                  </div>

                  {scoutError && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--rg-bad)]/35 bg-[var(--rg-bad)]/10 px-3 py-2 text-xs text-[var(--rg-bad)]">
                      <ShieldAlert size={14} className="shrink-0" aria-hidden="true" />
                      <span>{scoutError}</span>
                    </div>
                  )}

                  <AnimatePresence mode="wait">
                    {scoutReport ? (
                      <motion.div
                        key="scout-loaded"
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="mt-3 space-y-3 border-t border-[var(--rg-border)] pt-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-[var(--rg-border)] bg-[var(--rg-bg)]/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--rg-text)]">
                            Role: {scoutReport.playstyle}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--rg-text-2)]">{scoutReport.summary}</p>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="rounded-lg border border-[var(--rg-good)]/25 bg-[var(--rg-good)]/[0.06] p-3">
                            <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-wider text-[var(--rg-good)] uppercase">
                              Key Strengths
                            </span>
                            <ul className="space-y-1.5 text-xs text-[var(--rg-text-2)]">
                              {scoutReport.strengths.map((item, idx) => (
                                <li key={idx} className="flex items-start gap-2">
                                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[var(--rg-good)]" aria-hidden="true" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-lg border border-[var(--rg-bad)]/25 bg-[var(--rg-bad)]/[0.06] p-3">
                            <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-wider text-[var(--rg-bad)] uppercase">
                              Focus Areas
                            </span>
                            <ul className="space-y-1.5 text-xs text-[var(--rg-text-2)]">
                              {scoutReport.focusAreas.map((item, idx) => (
                                <li key={idx} className="flex items-start gap-2">
                                  <ShieldAlert size={13} className="mt-0.5 shrink-0 text-[var(--rg-bad)]" aria-hidden="true" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        <WeeklyDrillsCard
                          drills={scoutReport.weeklyDrills}
                          storageScope={playerId}
                        />
                      </motion.div>
                    ) : (
                      !scoutLoading && (
                        <p className="mt-2.5 text-xs leading-relaxed text-[var(--rg-text-3)]">
                          Generate an on-demand tactical summary from verified Rating, ADR, KAST, clutches, and map pool winrates.
                        </p>
                      )
                    )}
                  </AnimatePresence>
                </motion.div>
             </motion.div>
          )}

          {activeTab === 'MATCHES' && (
            <motion.section key="MATCHES" {...panelMotion} aria-labelledby="match-history" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="match-history" className="font-sans text-xl font-bold normal-case">Match history</h2>
                  <p role="status" className="mt-1 text-xs text-white/65">{filteredMatches.length} of {matches.length} matches · {filteredMatches.filter(hasConfirmedResult).length} with a result · {filteredMatches.filter(match => match.status === 'SYNCING').length} pending</p>
                </div>
                <form onSubmit={handleSubmitCode} className="profile-import">
                  <Field label="Match share code" isLabelHidden autoComplete="one-time-code" value={submitCode} onChange={setSubmitCode} placeholder="CSGO-… share code" />
                  <Action label="Import match" type="submit" isDisabled={!submitCode.trim()} isLoading={isSubmitting} variant="secondary"/>
                </form>
                {importMessage&&<p role="status" className="basis-full text-sm text-white/80">{importMessage}</p>}
              </div>
              <div className="profile-filters rated-history-filters">
                <Selector label="Result" value={matchFilter} onChange={value => updateSection({ result: value })}
                  width={160} size="lg" presentation="adaptive" options={[
                    { value: 'ALL', label: 'All results' }, { value: 'WIN', label: 'Wins' },
                    { value: 'LOSS', label: 'Losses' }, { value: 'TIE', label: 'Draws' },
                  ]} />
                <Selector label="Map" value={mapFilter} onChange={value => updateSection({ map: value })}
                  width={190} size="lg" hasSearch searchPlaceholder="Find a map…" presentation="adaptive"
                  options={[{ value: 'ALL', label: 'All maps' }, ...availableMaps.map(map => ({ value: map, label: mapName(map) }))]} />
                <Selector label="Mode" value={modeFilter} onChange={value => updateSection({ mode: value })}
                  width={170} size="lg" presentation="adaptive"
                  options={[{ value: 'ALL', label: 'All modes' }, ...availableModes.map(mode => ({ value: mode, label: mode }))]} />
                {(matchFilter !== 'ALL' || mapFilter !== 'ALL' || modeFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      const prev = { result: matchFilter, map: mapFilter, mode: modeFilter };
                      updateSection({ result: 'ALL', map: 'ALL', mode: 'ALL' });
                      navigate_toast.showToast({
                        message: 'Match filters cleared',
                        tone: 'info',
                        undoLabel: 'Undo',
                        onUndo: () => updateSection(prev),
                      });
                    }}
                    className="min-h-11 cursor-pointer px-2 text-sm font-semibold text-accent"
                  >
                    Clear filters
                  </button>
                )}
              </div>
              {filteredMatches.length === 0 && <p className="rated-placeholder p-8 text-center text-sm text-white/70">{matches.length ? 'No matches meet these filters.' : 'No matches have been imported for this player yet.'}</p>}
              {filteredMatches.some(match => match.retryAvailable) && (
                <p className="text-sm text-white/70">To retry an unavailable analysis, submit its share code again.</p>
              )}
              {filteredMatches.length > 0 && <PlayerMatchTable key={[matchFilter, mapFilter, modeFilter].join("|")} matches={filteredMatches} from={historyPath} playerSteamId={playerId} />}
            </motion.section>
          )}

          {activeTab === 'INVENTORY' && (
             <motion.div key="INVENTORY" {...panelMotion}>
                <InventoryTab steamId={String(profile.steamid)} />
             </motion.div>
          )}

          {activeTab === 'COMMUNITY' && (
             <motion.div key="COMMUNITY" {...panelMotion} className="space-y-12">
                <section aria-label="Community reputation" className="rated-glow-card rounded-xl border border-accent/20 bg-surface/85 p-5">
                  <h2 className="text-lg font-bold">Community reputation</h2>
                  <p className="mt-1 text-sm text-white/75">
                    {trust?.total ? trust.score + '% · ' + trust.positive + ' positive out of ' + trust.total + ' votes' : 'No community votes yet'}
                  </p>
                  <p className="mt-2 max-w-xl text-xs text-white/60">Based on community votes. The calculation starts with three positive and three negative votes as a neutral baseline, so a small sample has less influence.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="profile-action cursor-pointer active:scale-[0.97]" disabled={currentVote?.pending} onClick={() => void submitTrustVote('POSITIVE')}>Vote positive</button>
                    <button type="button" className="profile-action cursor-pointer active:scale-[0.97]" disabled={currentVote?.pending} onClick={() => void submitTrustVote('NEGATIVE')}>Vote negative</button>
                  </div>
                  {currentVote?.message && <p role="status" className="mt-2 text-xs text-white/75">{currentVote.message}</p>}
                </section>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                   <div className="rated-glow-card rounded-xl border border-white/10 bg-surface/85 p-5 sm:p-8 flex flex-col relative overflow-hidden">
                      <SectionHeader title="BEHAVIOR SCORE" sub="TEAM PLAY & COMMUNICATION" />
                      <div className="mt-8 flex items-center justify-between">
                         <div className="flex flex-col">
                            <span className="text-6xl font-display font-black text-white tabular-nums">{social?.behavioral?.score || 100}</span>
                            <span className="text-[11px] font-mono text-muted uppercase tracking-[0.25em] mt-2">BEHAVIOR SCORE</span>
                         </div>
                         <div className="text-right">
                             <StatusBadge label={social?.behavioral?.label || 'GOOD'} color={social?.behavioral?.score > 80 ? 'gold' : 'blue'} />
                         </div>
                      </div>
                      <div className="mt-12 space-y-4">
                         <div className="flex items-center justify-between text-[11px] font-mono border-b border-white/10 pb-4">
                            <span className="text-muted uppercase">TEAM DAMAGE AVG</span>
                            <span className="text-white font-black tabular-nums">{Number(stats.avgTeamDamage || 0).toFixed(0)} HP</span>
                         </div>
                         <div className="flex items-center justify-between text-[11px] font-mono border-b border-white/10 pb-4">
                            <span className="text-muted uppercase">COMM REPORTS</span>
                            <span className="text-white font-black tabular-nums">{stats.toxicMessagesTotal || 0}</span>
                         </div>
                      </div>
                   </div>
                   <div className="rated-glow-card rounded-xl border border-white/10 bg-surface/85 p-5 sm:p-8 flex flex-col relative">
                      <SectionHeader title="COMMENDATIONS" sub="IN-GAME ENDORSEMENTS" />
                      <div className="grid grid-cols-3 gap-8 mt-12">
                         <div className="flex flex-col items-center">
                            <Heart size={32} className="text-danger mb-4" aria-hidden="true" />
                            <span className="text-4xl font-display font-black text-white tabular-nums">{social?.commends_friendly || 0}</span>
                            <span className="text-[11px] font-mono text-muted uppercase tracking-widest mt-2">FRIENDLY</span>
                         </div>
                         <div className="flex flex-col items-center">
                            <Award size={32} className="text-accent mb-4" aria-hidden="true" />
                            <span className="text-4xl font-display font-black text-white tabular-nums">{social?.commends_teacher || 0}</span>
                            <span className="text-[11px] font-mono text-muted uppercase tracking-widest mt-2">TEACHER</span>
                         </div>
                         <div className="flex flex-col items-center">
                            <Shield size={32} className="text-ct mb-4" aria-hidden="true" />
                            <span className="text-4xl font-display font-black text-white tabular-nums">{social?.commends_leader || 0}</span>
                            <span className="text-[11px] font-mono text-muted uppercase tracking-widest mt-2">LEADER</span>
                         </div>
                      </div>
                   </div>
                </div>
             </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
}
