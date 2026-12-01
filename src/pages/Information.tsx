import { useLocation, Link } from 'react-router-dom';
import { Panel, PageHeading } from '../components/ui';

const pages: Record<string, { title: string; summary: string; sections: [string, string][] }> = {
  '/methodology': {
    title: 'How we calculate', summary: 'What recorded evidence can tell you — and where it stops.',
    sections: [
      ['Kills and deaths', 'Kills count enemy eliminations. Team kills, suicides and world deaths are not enemy kills. Team membership and match result require reconciliation across side switches.'],
      ['Automatic checks are not independent validation', 'ADR/KAST consistency checks compare event-derived values and available demo counters. Passing these checks does not certify the complete scoreboard, the parser or every metric. Partial data remains labelled.'],
      ['Experimental metrics', 'Preaim, reaction time, time to damage, crosshair placement, derived scores and review signals are Beta. Definitions and visibility approximations can differ from other tools. They are not proof that a player cheated or that they did not.'],
      ['Missing evidence', 'Unavailable demos cannot be reconstructed from a hash. A missing value is not zero. Older records and incomplete telemetry may not support every analysis.'],
      ['Corrections', 'Historical corrections require an audit and preservation of the previous values. Data quality and parser changes must be tracked separately from the displayed statistic.'],
      ['Public API (Coming Soon)', 'Rated does not currently offer a public or external developer API. All telemetry endpoints are internal-only while data quality checks and schema stability are finalized.'],
    ],
  },
  '/privacy': {
    title: 'Privacy & Data Protection', summary: 'What data Rated processes, why we need it, and how you can remove yours.',
    sections: [
      ['Data we process', 'Rated processes public Steam identifiers (SteamID64, public persona name and avatar), CS2 match demo telemetry, and derived performance statistics. When you sign in with Steam OpenID, we never see or store your Steam password or email address. Optional Steam match authentication codes are stored solely to fetch your official match share codes.'],
      ['Cookies', 'Rated uses only a single strictly necessary session cookie (connect.sid) to keep you signed in. We do not use advertising cookies, analytics trackers, or third-party ad pixels.'],
      ['Service providers', 'Rated integrates Valve Steam Web API / Game Coordinator (authentication and match demos), Supabase (database storage), and Cloudflare (network security and HTTPS). Optional AI coaching summaries use either Google Gemini or a local Ollama model with sanitized telemetry only.'],
      ['Your EU / GDPR rights & self-service deletion', 'Under GDPR you have the right to access, correct, or erase your personal data. Registered users can immediately disconnect Steam sync or permanently delete and anonymize their account in Dashboard → Settings. Players appearing in shared match demos who never signed in can request profile removal via the Contact page.'],
    ],
  },
  '/terms': {
    title: 'Terms of Use', summary: 'Fair use rules, observational data disclaimers, and service boundaries.',
    sections: [
      ['Early access & accuracy', 'Demo telemetry and derived metrics may evolve after parser updates or audits. Always check quality labels (Verified demo / Partial data) and the underlying match evidence when interpreting statistics.'],
      ['Observational signals only', 'Statistical anomalies, trust indicators, and community votes are observational only and are never proof of cheating. Do not use Rated to harass, dox, or make unsupported accusations against other players.'],
      ['Independent project', 'Rated is an independent community project and is not affiliated with, endorsed by, or sponsored by Valve Corporation. Steam and Counter-Strike are trademarks of Valve Corporation.'],
      ['Account & data control', 'You may unlink your Steam sync codes or delete your account at any time from Dashboard → Settings.'],
    ],
  },
  '/contact': {
    title: 'Contact', summary: 'Support and privacy contact details are being prepared for early access.',
    sections: [['Temporary placeholder', 'teste@gmail.com is a configuration placeholder, not a confirmed monitored support address. Do not send personal data or access codes to it.'], ['Contact availability', 'A working support channel and the identity of the responsible operator must be published before public launch.']],
  },
};

export default function Information() {
  const { pathname } = useLocation();
  const page = pages[pathname] || pages['/methodology'];
  return <article className="information-page mx-auto max-w-4xl px-5 py-12">
    <PageHeading eyebrow="Rated · transparency" title={page.title} description={page.summary} />
    <Panel>{page.sections.map(([title, text]) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}</Panel>
    {pathname === '/privacy' && <p className="mt-6"><a href="https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en" target="_blank" rel="noopener noreferrer">European Commission: personal data rights ↗</a></p>}
    <p className="mt-6"><Link to="/methodology">How we calculate</Link> · <Link to="/contact">Contact</Link></p>
  </article>;
}
