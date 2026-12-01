import { PlayerMatchCard } from '../components/MatchCard';
import { Action, Field, PageHeading } from '../components/ui';
import { LoadError, PageSkeleton } from '../components/LoadingStates';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User, Settings, MessageSquare, Activity, Lock,
  ExternalLink, ChevronLeft, ChevronRight, LayoutDashboard,
  ShieldCheck, Crosshair,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '../lib/utils';
import {
  getWingmanRankName,
  getPremierBadge,
  getPremierColor,
  getWingmanRankIcon,
} from '../lib/ranks';

// --- TACTICAL UTILS ---
const SectionHeader = ({ title, sub, id }: { title: string; sub?: string; id?: string }) => (
  <div className="mb-8 border-l-4 border-accent pl-6">
    <h2 id={id} className="text-3xl font-display font-black text-white tracking-[0.14em] uppercase leading-none">{title}</h2>
    {sub && <p className="text-[11px] font-mono text-accent/80 uppercase tracking-[0.2em] mt-2">{sub}</p>}
  </div>
);

// --- MAIN PAGE ---

export default function Dashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'settings' || requestedTab === 'received' ? requestedTab : 'profile';
  const setActiveTab = (tab: string) => setSearchParams(tab === 'profile' ? {} : { tab });
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const [fullPlayerData, setFullPlayerData] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutFailed(false);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Sign out failed');
      window.location.assign('/');
    } catch {
      setLogoutFailed(true);
      setLoggingOut(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setLoadFailed(false);
    async function loadDashboard() {
      const session = await fetch('/api/auth/me', { signal });
      if (!session.ok) throw new Error('Session unavailable');
      const data = await session.json();
      if (!data.authenticated) {
        navigate('/auth/login');
        return;
      }
      const steamId = data.user.steam_id || data.user._json?.steamid;
      const response = await fetch(`/api/player/${steamId}`, { signal });
      if (!response.ok) throw new Error('Player unavailable');
      const playerData = await response.json();
      if (signal.aborted) return;
      setUser({ ...data.user, reputation: data.reputation });
      setFullPlayerData(playerData);
    }
    loadDashboard()
      .catch(() => { if (!signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [navigate, retry]);

  if (loading) return <PageSkeleton kind="player" />;
  if (loadFailed) return <LoadError title="Dashboard unavailable" onRetry={() => setRetry(value => value + 1)} />;

  if (!user) return null;

  const premier = Number(fullPlayerData?.profile?.premierRating) || 0;
  const wingman = Number(fullPlayerData?.profile?.wingmanRank) || 0;
  const trust = user.reputation?.total > 0 ? user.reputation.score : null;
  const matchCount = fullPlayerData?.user?.stats?.totalMatches ?? fullPlayerData?.matches?.length ?? 0;
  const profile = user._json || {};
  const steamId = user.steam_id || profile.steamid;

  return (
    <div className="dashboard-page min-h-screen overflow-x-clip bg-transparent text-text selection:bg-accent/20 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-12">
        
        {/* SIDE ARCHIVE */}
        <div className="w-full shrink-0 lg:w-80 space-y-6">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="rated-glow-card rounded-2xl border border-white/15 bg-surface/85 p-5 sm:p-8 relative overflow-hidden group backdrop-blur-md"
          >
            <div className="relative mb-6 text-center">
              {profile.avatarfull && !avatarFailed ? (
                <img 
                  src={profile.avatarfull} 
                  alt={profile.personaname || 'Player avatar'} 
                  onError={() => setAvatarFailed(true)}
                  className="w-28 h-28 rounded-2xl border-2 border-accent/75 group-hover:scale-105 transition-transform duration-200 ease-out mx-auto object-cover" 
                />
              ) : (
                <div
                  aria-label={profile.personaname || 'Player avatar'}
                  className="mx-auto flex h-28 w-28 items-center justify-center rounded-2xl border-2 border-accent/75 bg-[var(--rg-n-900)] font-display text-3xl font-bold text-accent"
                >
                  {(profile.personaname || 'P').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="absolute -bottom-2 right-[calc(50%-3.5rem)] rounded-lg bg-accent p-1.5 text-[var(--rg-on-accent)] border-2 border-background shadow-md">
                <User size={14} aria-hidden="true" />
              </div>
            </div>
            <h2 className="truncate text-2xl font-display font-bold text-white tracking-tight text-center">{profile.personaname}</h2>
            <div className="flex items-center justify-center gap-2 mt-1.5 text-[11px] font-mono text-accent uppercase tracking-wider">
              <span className="rated-live-dot text-accent" aria-hidden="true" />
              Steam account linked
            </div>
            
            <div className="grid grid-cols-2 gap-4 mt-6 pt-6 border-t border-white/10">
              <div className="text-center">
                <div className="text-2xl font-display font-black text-accent tabular-nums">{trust != null ? `${trust}%` : '—'}</div>
                <div className="text-[11px] font-mono text-muted uppercase tracking-wider">Community votes</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-display font-black text-white tabular-nums">{matchCount}</div>
                <div className="text-[11px] font-mono text-muted uppercase tracking-wider">Total Matches</div>
              </div>
            </div>
          </motion.div>
 
          <div className="rated-placeholder space-y-3 p-6">
            <h3 className="text-sm font-semibold text-white">Match import</h3>
            <p className="text-sm leading-relaxed text-white/75">
              {fullPlayerData?.user?.syncConfigured
                ? 'Steam match access is configured. Check your settings to update the codes.'
                : 'Add your Steam match authentication code and a recent share code to import your history.'}
            </p>
            <button type="button" onClick={() => setActiveTab('settings')} className="rated-interactive cursor-pointer text-sm font-semibold text-accent hover:underline">
              Sync settings
            </button>
          </div>


          <nav aria-label="Dashboard sections" className="dashboard-nav flex flex-col gap-2">
            {[
              { id: 'profile', icon: LayoutDashboard, label: 'HOME' },
              { id: 'received', icon: MessageSquare, label: 'HISTORY' },
              { id: 'settings', icon: Settings, label: 'SETTINGS' }
            ].map((tab) => (
              <button 
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center justify-between px-6 py-4 border transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 text-left group",
                  activeTab === tab.id 
                    ? "bg-accent text-[var(--rg-on-accent)] border-accent" 
                    : "bg-accent/5 border-accent/10 text-accent/80 hover:text-accent hover:bg-accent/10"
                )}
              >
                <div className="flex items-center gap-4">
                  <tab.icon size={16} aria-hidden="true" />
                  <span className="text-[11px] font-mono font-bold uppercase tracking-widest">{tab.label}</span>
                </div>
                {activeTab === tab.id && <ChevronRight size={14} aria-hidden="true" />}
              </button>
            ))}
            <button 
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="flex min-h-[44px] cursor-pointer items-center gap-4 px-6 py-4 border border-danger/20 bg-danger/5 text-danger/80 hover:text-danger hover:bg-danger/10 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/60 disabled:cursor-not-allowed disabled:opacity-50 text-left uppercase text-[11px] font-mono font-bold tracking-widest"
              >
                <Lock size={16} aria-hidden="true" />
                {loggingOut ? 'SIGNING OUT...' : 'LOGOUT'}
            </button>
            {logoutFailed && (
              <p role="alert" className="px-2 text-xs text-danger">
                Could not sign out. Try again.
              </p>
            )}
          </nav>
        </div>

        {/* MAIN DATA FEED */}
        <div className="min-w-0 flex-1 space-y-12">
          <AnimatePresence mode="wait">
            {activeTab === 'profile' && (
              <motion.div 
                key="profile" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                className="space-y-12"
              >
                <PageHeading eyebrow="Your account" title="Player dashboard" description="Your profile, connected account and match history, in one place." icon={<LayoutDashboard/>}/>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="min-w-0 border border-accent/20 bg-accent/5 p-5 sm:p-8 relative overflow-hidden group">
                    <SectionHeader title="PROFILE" sub="Account Details" />
                    <div className="space-y-8 mt-10">
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono text-muted uppercase tracking-widest block mb-1">Player Name</span>
                        <span className="block truncate text-2xl font-display font-bold text-white">{profile.personaname}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono text-muted uppercase tracking-widest block mb-1">Steam ID</span>
                        <span className="block break-all text-lg font-mono text-accent tabular-nums">{steamId}</span>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 border border-accent/20 bg-accent/5 p-5 sm:p-8 relative overflow-hidden group flex flex-col">
                    <SectionHeader title="STATISTICS" sub="Current Ranks" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                       <div className="rounded-xl p-4 border border-accent/10 bg-background/60 flex items-center justify-center group/rank overflow-hidden relative min-h-[56px]">
                          <div className="relative inline-flex shrink-0 items-center justify-center">
                             <img src={getPremierBadge(premier)} className="h-10 w-auto object-contain opacity-75 group-hover/rank:opacity-100 transition-opacity duration-150 ease-out drop-shadow-lg" alt="Premier" />
                             <div className="absolute inset-y-0 left-[24%] right-[9%] flex items-center justify-center">
                               <span className="text-lg font-display font-bold tracking-tight leading-none tabular-nums" style={{ color: getPremierColor(premier) }}>
                                  {premier > 0 ? premier.toLocaleString() : '—'}
                               </span>
                             </div>
                          </div>
                       </div>
                       <div className="rounded-xl p-4 border border-accent/10 bg-background/60 flex min-w-0 items-center justify-between gap-2 group/rank overflow-hidden relative min-h-[56px]">
                          <img src={getWingmanRankIcon(wingman)} className="h-6 w-auto shrink-0 object-contain opacity-75 group-hover/rank:opacity-100 transition-opacity duration-150 ease-out" alt="Wingman" />
                          <span className="min-w-0 truncate text-lg font-display font-bold text-white leading-none">
                             {wingman > 0 ? getWingmanRankName(wingman) : '—'}
                          </span>
                       </div>
                    </div>
                    <div className="mt-8 rounded-xl flex flex-wrap justify-between items-center gap-3 p-4 border border-accent/10 bg-background/60">
                       <div className="flex items-center gap-2">
                         <span className="text-[11px] font-mono text-muted uppercase tracking-widest">Community votes</span>
                         <span className="rounded-full border border-dashed border-[var(--rg-warn)]/55 bg-[var(--rg-warn-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-warn)]">Beta</span>
                       </div>
                       <div className="flex flex-col items-end gap-2">
                          <span className="text-xl font-display font-bold text-accent tabular-nums">{trust == null ? 'No votes yet' : `${trust}%`}</span>
                          <div className="w-32 h-1 bg-accent/20 overflow-hidden rounded-full">
                             <div className="h-full bg-accent transition-[width] duration-200 ease-out" style={{ width: `${trust != null ? Math.min(100, Math.max(0, Number(trust))) : 0}%` }} />
                          </div>
                       </div>
                    </div>
                    <button 
                      type="button"
                      onClick={() => navigate(`/player/${steamId}`)}
                      className="mt-8 rounded-xl cursor-pointer py-4 bg-accent text-[var(--rg-on-accent)] text-[11px] font-mono font-bold uppercase tracking-widest hover:bg-[var(--rg-accent-hover)] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] border border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      VIEW FULL PROFILE <ExternalLink size={14} className="inline ml-2" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* RECENT ACTIVITY LOG */}
                <div className="border border-accent/20 bg-accent/5 p-5 sm:p-8 relative overflow-hidden">
                   <SectionHeader title="HISTORY" sub="Recent Activity" />
                   <div className="space-y-2 mt-8">
                      {fullPlayerData?.matches && fullPlayerData.matches.length > 0 ? (
                        fullPlayerData.matches.slice(0, 10).map((match: any) => (
                          <PlayerMatchCard key={match.id} match={match} from="/dashboard?tab=received" />
                        ))
                      ) : (
                        <div className="rounded-xl py-16 px-4 text-center border-2 border-dashed border-white/15 bg-background/30">
                           <Activity size={32} className="mx-auto mb-4 text-accent/60" aria-hidden="true" />
                           <p className="text-xs font-mono text-muted uppercase tracking-[0.16em]">No matches imported yet.</p>
                           <button type="button" onClick={() => setActiveTab('settings')} className="mt-4 cursor-pointer text-sm font-semibold text-accent transition-colors duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded">Set up match import</button>
                        </div>
                      )}
                   </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div key="settings" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-12">
                 <PageHeading eyebrow="Connections" title="Sync settings" description="Connect your Steam match history and choose where your imports begin." icon={<Settings/>}/>
                 
                 <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                    <div className="min-w-0 border border-accent/20 bg-accent/5 p-5 sm:p-8 relative overflow-hidden">
                       <SectionHeader title="SYNC KEYS" sub="Steam Authentication" />
                       <a
                         href="https://help.steampowered.com/en/wizard/HelpWithGameIssue/?appid=730&issueid=128"
                         target="_blank"
                         rel="noopener noreferrer"
                         className="rated-interactive mt-5 inline-flex items-center gap-2 rounded-lg border border-accent/40 px-4 py-3 text-sm font-semibold text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                       >
                         Get your codes on Steam <ExternalLink size={16} aria-hidden="true" />
                       </a>
                       <ConfigForm />
                    </div>
                    <div className="min-w-0 border border-accent/20 bg-accent/5 p-5 sm:p-8 relative overflow-hidden">
                       <SectionHeader title="INSTRUCTIONS" sub="How to Sync" />
                       <div className="mt-6 space-y-4 text-sm leading-relaxed text-white/75">
                          <ol className="list-decimal space-y-3 pl-5">
                             <li>Sign in to Steam Support with the account you play CS2 on.</li>
                             <li>Copy your Game Authentication Code, or create one if needed.</li>
                             <li>Copy the most recent match token, which starts with CSGO-.</li>
                             <li>Paste both codes here and select Save Settings.</li>
                          </ol>
                          <p>If Steam shows no recent match token, finish an official CS2 match and check again.</p>
                       </div>
                    </div>
                 </div>

                 <NotificationsPanel />

                 <AccountPrivacyPanel />
              </motion.div>
            )}

            {activeTab === 'received' && (
              <motion.div key="history" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-12">
                 <PageHeading eyebrow="Your record" title="Match history" description="Revisit your matches and explore the performance behind each result." icon={<Crosshair/>}/>

                 <div className="space-y-4">
                    {fullPlayerData?.matches && fullPlayerData.matches.length > 0 ? (
                      fullPlayerData.matches.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((match: any) => (
                        <PlayerMatchCard key={match.id} match={match} from="/dashboard?tab=received" showStats />
                      ))
                    ) : (
                      <div className="rounded-xl py-20 px-4 text-center border-2 border-dashed border-white/15 bg-background/30">
                         <Activity size={40} className="mx-auto mb-5 text-accent/60" aria-hidden="true" />
                         <p className="text-sm text-muted">No matches imported yet. Add your Steam sync codes in Settings to start importing.</p>
                         <button type="button" onClick={() => setActiveTab('settings')} className="mt-4 cursor-pointer text-sm font-semibold text-accent transition-colors duration-150 ease-out hover:underline">Open sync settings</button>
                      </div>
                    )}
                 </div>

                 {fullPlayerData?.matches && fullPlayerData.matches.length > itemsPerPage && (
                   <div className="flex items-center gap-4 justify-end mt-8">
                     <button 
                       type="button"
                       aria-label="Previous page"
                       onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                       disabled={currentPage === 1}
                       className="min-h-[44px] min-w-[44px] rounded-lg cursor-pointer flex items-center justify-center p-3 border border-white/10 text-muted hover:text-accent hover:border-accent/40 transition-[border-color,color,transform] duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-30"
                     >
                       <ChevronLeft size={16} aria-hidden="true" />
                     </button>
                     <span className="text-[11px] font-mono text-muted uppercase tracking-widest tabular-nums">Page {currentPage} of {Math.ceil(fullPlayerData.matches.length / itemsPerPage)}</span>
                     <button 
                       type="button"
                       aria-label="Next page"
                       onClick={() => setCurrentPage(p => Math.min(Math.ceil(fullPlayerData.matches.length / itemsPerPage), p + 1))}
                       disabled={currentPage === Math.ceil(fullPlayerData.matches.length / itemsPerPage)}
                       className="min-h-[44px] min-w-[44px] rounded-lg cursor-pointer flex items-center justify-center p-3 border border-white/10 text-muted hover:text-accent hover:border-accent/40 transition-[border-color,color,transform] duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-30"
                     >
                       <ChevronRight size={16} aria-hidden="true" />
                     </button>
                   </div>
                 )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function ConfigForm() {
  const [authCode, setAuthCode] = useState('');
  const [matchId, setMatchId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    fetch('/api/user/settings')
      .then(res => res.json())
      .then(data => {
        setAuthCode(data.auth_code || '');
        setMatchId(data.latest_match_id || '');
      })
      .catch(console.error);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(false);
    setSaved(false);
    try {
      const res = await fetch('/api/user/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authCode: authCode.trim(), matchId: matchId.trim() })
      });
      if (!res.ok) throw new Error('Settings could not be saved');
      {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (e) {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 mt-8">
       {saveError && <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-white">Could not save the Steam codes. Check their format and try again.</p>}
       <div className="space-y-2">
          <Field
            id="sync-auth-code"
            label="Match authentication code"
            type="password"
            value={authCode}
            onChange={setAuthCode}
            placeholder="XXXX-XXXXX-XXXX"
          />
          <p className="text-xs text-muted">
            Found in your Steam Personal Game Data under &ldquo;Access to Your Match History&rdquo;.
          </p>
       </div>
       <div className="space-y-2">
          <Field
            id="sync-share-code"
            label="Starting match share code"
            type="text"
            value={matchId}
            onChange={setMatchId}
            placeholder="CSGO-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
          />
          <p className="text-xs text-muted">
            Paste the oldest match code from{' '}
            <a
              href="https://steamcommunity.com/my/gcpd/730/?tab=matchhistorypremier"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline hover:text-white"
            >
              Steam Match History
            </a>{' '}
            to crawl forward from that match.
          </p>
       </div>
       <Action label={saved?'Settings saved':'Save settings'} variant="primary" onClick={handleSave} isLoading={saving} width="100%" icon={<ShieldCheck size={16}/>}/>
    </div>
  );
}

function NotificationsPanel() {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [steamDmEnabled, setSteamDmEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/user/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setWebhookUrl(data.discord_webhook_url || '');
        setSteamDmEnabled(data.steam_dm_enabled !== false);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/user/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordWebhookUrl: webhookUrl.trim(),
          steamDmEnabled,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const fallback = res.status === 403
          ? 'Blocked (HTTP 403) — open the site using your configured APP_URL domain.'
          : `Could not save notification preferences (HTTP ${res.status})`;
        throw new Error(err?.error || fallback);
      }
      setStatusMsg('Notification preferences saved. Only your own matches will be sent.');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not save notification preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    const trimmed = webhookUrl.trim();
    if (!trimmed) {
      setErrorMsg('Paste a Discord Webhook URL first to test it.');
      return;
    }
    setTesting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/user/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discordWebhookUrl: trimmed, testDiscordWebhook: true }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const fallback = res.status === 403
          ? 'Blocked (HTTP 403) — open the site using your configured APP_URL domain.'
          : `Webhook test failed (HTTP ${res.status})`;
        throw new Error(err?.error || fallback);
      }
      setStatusMsg('Test embed sent to your Discord channel! Click Save to keep this webhook.');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not reach Discord webhook.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section
      aria-labelledby="notifications-settings-heading"
      className="relative overflow-hidden border border-accent/20 bg-accent/5 p-5 sm:p-8"
    >
      <SectionHeader id="notifications-settings-heading" title="NOTIFICATIONS" sub="Discord & Steam Bot" />
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--rg-text-2)]">
        Receive automatic summaries right after your CS2 demos finish analyzing. Each player configures their own destination — only matches you participate in are sent.
      </p>

      {statusMsg && (
        <p role="status" className="mt-4 rounded-lg border border-accent/35 bg-accent/10 px-4 py-2.5 text-sm text-white">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="mt-4 rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-bad-soft)] px-4 py-2.5 text-sm text-white">
          {errorMsg}
        </p>
      )}

      <div className="mt-6 space-y-6">
        <div className="space-y-2">
          <Field
            id="notifications-discord-webhook"
            label="Personal Discord Webhook URL (optional)"
            type="text"
            value={webhookUrl}
            onChange={setWebhookUrl}
            placeholder="https://discord.com/api/webhooks/..."
          />
          <p className="text-xs text-muted">
            In Discord: Channel Settings → Integrations → Webhooks → Copy Webhook URL. Leave empty to disable Discord posts.
          </p>
        </div>

        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-white/10 bg-[var(--rg-surface)]/70 p-4">
          <div className="min-w-0 space-y-1">
            <span className="block text-sm font-semibold text-white">Steam Bot match DMs</span>
            <span className="block text-xs leading-relaxed text-[var(--rg-text-2)]">
              Get a Steam chat message with your K/D, ADR, Rating and match link after every analyzed game. Requires adding the Rated Steam Bot as a friend on Steam.
            </span>
          </div>
          <input
            type="checkbox"
            checked={steamDmEnabled}
            onChange={(e) => setSteamDmEnabled(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--rg-accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || testing}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-accent bg-accent px-5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--rg-on-accent)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save notifications'}
          </button>
          <button
            type="button"
            onClick={handleTestWebhook}
            disabled={testing || saving || !webhookUrl.trim()}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[var(--rg-surface)] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {testing ? 'Sending test…' : 'Send test to Discord'}
          </button>
        </div>
      </div>
    </section>
  );
}

function AccountPrivacyPanel() {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUnlinkSync = async () => {
    if (unlinking) return;
    setUnlinking(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/user/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authCode: '', matchId: '' }),
      });
      if (!res.ok) throw new Error('Could not unlink Steam sync');
      setStatusMsg('Steam sync disconnected. Automatic match imports are paused.');
    } catch {
      setErrorMsg('Could not disconnect Steam sync right now. Please try again.');
    } finally {
      setUnlinking(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/user/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('Account deletion failed');
      window.location.href = '/';
    } catch {
      setErrorMsg('Could not delete your account right now. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="privacy-controls-heading"
      className="relative overflow-hidden rounded-xl border border-[var(--rg-bad)]/30 bg-[var(--rg-bad-soft)]/30 p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <h2 id="privacy-controls-heading" className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--rg-bad)]">
            Privacy &amp; Data Control (GDPR)
          </h2>
          <p className="text-sm leading-relaxed text-[var(--rg-text-2)]">
            You can pause automatic demo imports at any time, or permanently unlink your Steam sync codes, anonymize your profile name and avatar, and delete your Rated account.
          </p>
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mt-4 rounded-lg border border-accent/35 bg-accent/10 px-4 py-2.5 text-sm text-white">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="mt-4 rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-bad-soft)] px-4 py-2.5 text-sm text-white">
          {errorMsg}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleUnlinkSync}
          disabled={unlinking || deleting}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[var(--rg-surface)] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:border-white/30 hover:bg-[var(--rg-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {unlinking ? 'Disconnecting…' : 'Disconnect Steam sync'}
        </button>

        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={deleting}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-[var(--rg-bad)]/50 bg-[var(--rg-bad-soft)] px-4 text-xs font-semibold text-[var(--rg-bad)] transition-colors duration-150 hover:border-[var(--rg-bad)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-bad)]/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Delete account &amp; anonymize data
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDeleteAccount}
              disabled={deleting}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-[var(--rg-bad)] bg-[var(--rg-bad)] px-4 text-xs font-bold text-white transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-bad)]/60 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Confirm permanent deletion'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={deleting}
              className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-white/15 bg-[var(--rg-surface)] px-3.5 text-xs font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
