import { Fragment } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

const LABELS: Record<string, string> = {
  app: 'Home', student: 'Dashboard', mentor: 'Dashboard', volunteer: 'Dashboard', coordinator: 'Dashboard', admin: 'Dashboard', learning: 'Learning Hub',
  assistance: 'Financial assistance', universities: 'University tools', vault: 'Shared logins', registry: 'Accounts & access', control: 'Control centre', users: 'Users', audit: 'Audit log', database: 'Database workspace', accounts: 'Account creator', manage: 'Management', live: 'Live classes', faq: 'FAQ', dfap: 'Financial assistance',
};
const isId = (s: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) || /^\d+$/.test(s);
const pretty = (s: string) => LABELS[s] ?? (isId(s) ? 'Details' : s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));

export default function Breadcrumbs({ home }: { home: string }) {
  const { pathname } = useLocation();
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'app' || parts.length < 2) return null;
  const crumbs = parts.map((p, i) => ({ label: i === 0 ? 'Home' : pretty(p), to: i === 0 ? home : '/' + parts.slice(0, i + 1).join('/') }));
  if (crumbs.length === 2 && ['Dashboard'].includes(crumbs[1].label)) return null;
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-sm text-[var(--muted)]">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((c, i) => (
          <Fragment key={c.to + i}>
            {i > 0 && <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>}
            <li>{i === crumbs.length - 1 ? <span aria-current="page" className="font-medium text-[var(--heading)]">{c.label}</span> : <Link to={c.to} className="underline-offset-2 hover:underline">{c.label}</Link>}</li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
