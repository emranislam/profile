import { Briefcase, FileText, Heart } from 'lucide-react';
import { budget, ago, money } from '../api.js';
import { Link } from '../router.jsx';
import { useApi, Loadable, Empty, Badge, PageTitle } from '../ui.jsx';
import { JobCard } from './Jobs.jsx';

export function MyJobs() {
  const q = useApi('/jobs/mine');
  return (
    <div>
      <PageTitle action={<Link to="/jobs/new" className="btn-primary">Post a job</Link>}>My jobs</PageTitle>
      <Loadable q={q}>
        {(jobs) => (jobs.length === 0 ? (
          <Empty icon={Briefcase} title="You haven't posted a job yet">
            <Link to="/jobs/new" className="btn-primary mt-4">Post your first job</Link>
          </Empty>
        ) : (
          <div className="space-y-3">
            {jobs.map((j) => (
              <Link key={j.id} to={`/jobs/${j.id}`} className="card flex flex-wrap items-center justify-between gap-4 p-5 transition hover:border-brand-300">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{j.title}</p>
                  <p className="mt-1 text-sm text-slate-500">{j.budget_type === 'hourly' ? 'Hourly' : 'Fixed'} · {budget(j)} · Posted {ago(j.created_at)}</p>
                </div>
                <div className="flex items-center gap-6 text-center text-sm">
                  <div><p className="text-xl font-bold">{j.proposals_count}</p><p className="text-xs text-slate-500">Proposals</p></div>
                  <div><p className="text-xl font-bold">{j.hires}</p><p className="text-xs text-slate-500">Hired</p></div>
                  <Badge status={j.status} />
                </div>
              </Link>
            ))}
          </div>
        ))}
      </Loadable>
    </div>
  );
}

export function MyProposals() {
  const q = useApi('/proposals/mine');
  return (
    <div>
      <PageTitle action={<Link to="/jobs" className="btn-primary">Find work</Link>}>My proposals</PageTitle>
      <Loadable q={q}>
        {(list) => (list.length === 0 ? (
          <Empty icon={FileText} title="No proposals yet">
            <Link to="/jobs" className="btn-primary mt-4">Browse jobs</Link>
          </Empty>
        ) : (
          <div className="card divide-y divide-slate-100">
            {list.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="min-w-0">
                  <Link to={`/jobs/${p.job_id}`} className="font-semibold text-slate-900 hover:text-brand-700">{p.job_title}</Link>
                  <p className="mt-1 text-sm text-slate-500">{p.client_name} · Bid {money(p.bid_cents)}{p.budget_type === 'hourly' ? '/hr' : ''} · {ago(p.created_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  {p.contract_id && <Link to={`/contracts/${p.contract_id}`} className="link text-sm">Contract →</Link>}
                  <Badge status={p.status} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </Loadable>
    </div>
  );
}

export function SavedJobs() {
  const q = useApi('/jobs/saved');
  return (
    <div>
      <PageTitle>Saved jobs</PageTitle>
      <Loadable q={q}>
        {(jobs) => (jobs.length === 0
          ? <Empty icon={Heart} title="No saved jobs">Tap the heart on a job to save it for later.</Empty>
          : <div className="space-y-3">{jobs.map((j) => <JobCard key={j.id} job={j} />)}</div>)}
      </Loadable>
    </div>
  );
}
