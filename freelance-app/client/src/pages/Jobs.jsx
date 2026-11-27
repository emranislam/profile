import { useEffect, useState } from 'react';
import { Search, Heart, Briefcase, SlidersHorizontal, MapPin } from 'lucide-react';
import { api, budget, ago } from '../api.js';
import { Link, navigate, query } from '../router.jsx';
import { useApp, useApi, Loadable, Empty, Pager, Skills } from '../ui.jsx';

const LEVELS = { entry: 'Entry level', intermediate: 'Intermediate', expert: 'Expert' };

export default function Jobs({ search }) {
  const { meta } = useApp();
  const params = query(search);
  const q = useApi(`/jobs?${new URLSearchParams(params)}`);
  const [text, setText] = useState(params.q || '');
  const [showFilters, setShowFilters] = useState(false);
  useEffect(() => setText(params.q || ''), [params.q]);

  const set = (patch) => {
    const next = { ...params, ...patch };
    if (!('page' in patch)) delete next.page;
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] == null) && delete next[k]);
    const s = new URLSearchParams(next).toString();
    navigate(`/jobs${s ? `?${s}` : ''}`);
  };

  const Radio = ({ name, value, label }) => (
    <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
      <input type="radio" className="accent-brand-600" checked={(params[name] || '') === value} onChange={() => set({ [name]: value })} />
      {label}
    </label>
  );

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input className="input rounded-full py-3 pl-11" placeholder="Search jobs by keyword or skill" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <button className="btn-primary">Search</button>
        <button type="button" className="btn-ghost md:hidden" onClick={() => setShowFilters(!showFilters)} aria-label="Filters"><SlidersHorizontal className="h-5 w-5" /></button>
      </form>

      <div className="grid gap-6 md:grid-cols-[230px_1fr]">
        <aside className={`${showFilters ? 'block' : 'hidden'} space-y-6 md:block`}>
          <div>
            <p className="mb-2 text-sm font-bold">Category</p>
            <select className="input" value={params.category || ''} onChange={(e) => set({ category: e.target.value })}>
              <option value="">All categories</option>
              {meta.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <p className="mb-1 text-sm font-bold">Job type</p>
            <Radio name="budget_type" value="" label="Any" />
            <Radio name="budget_type" value="fixed" label="Fixed price" />
            <Radio name="budget_type" value="hourly" label="Hourly" />
          </div>
          <div>
            <p className="mb-1 text-sm font-bold">Experience level</p>
            <Radio name="experience" value="" label="Any" />
            {Object.entries(LEVELS).map(([v, l]) => <Radio key={v} name="experience" value={v} label={l} />)}
          </div>
          <div>
            <p className="mb-2 text-sm font-bold">Budget (USD)</p>
            <div className="flex items-center gap-2">
              <input className="input" type="number" min="0" key={'min' + (params.min || '')} placeholder="Min" defaultValue={params.min || ''} onBlur={(e) => set({ min: e.target.value })} />
              <span className="text-slate-400">–</span>
              <input className="input" type="number" min="0" key={'max' + (params.max || '')} placeholder="Max" defaultValue={params.max || ''} onBlur={(e) => set({ max: e.target.value })} />
            </div>
          </div>
          {Object.keys(params).length > 0 && <button className="link text-sm" onClick={() => navigate('/jobs')}>Clear all filters</button>}
        </aside>

        <section>
          <Loadable q={q}>
            {(data) => (
              <>
                <div className="mb-3 flex items-center justify-between text-sm text-slate-600">
                  <span>{data.total} job{data.total === 1 ? '' : 's'} found</span>
                  <select className="rounded-lg border-slate-300 py-1.5 text-sm" value={params.sort || ''} onChange={(e) => set({ sort: e.target.value })}>
                    <option value="">Newest first</option>
                    <option value="budget">Highest budget</option>
                  </select>
                </div>
                {data.items.length === 0 ? <Empty icon={Briefcase} title="No jobs match your search">Try other keywords or remove some filters.</Empty> : (
                  <div className="space-y-3">{data.items.map((j) => <JobCard key={j.id} job={j} />)}</div>
                )}
                <Pager page={data.page} pages={data.pages} onPage={(p) => set({ page: String(p) })} />
              </>
            )}
          </Loadable>
        </section>
      </div>
    </div>
  );
}

export function JobCard({ job }) {
  const { me, toast } = useApp();
  const [saved, setSaved] = useState(job.saved);
  const toggleSave = async (e) => {
    e.preventDefault();
    if (!me) return navigate('/login');
    try {
      if (saved) await api.del(`/jobs/${job.id}/save`); else await api.post(`/jobs/${job.id}/save`);
      setSaved(!saved);
    } catch (err) { toast(err.message, 'error'); }
    return undefined;
  };
  return (
    <Link to={`/jobs/${job.id}`} className="card block p-5 transition hover:border-brand-300 hover:shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Posted {ago(job.created_at)}</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900 hover:text-brand-700">{job.title}</h3>
        </div>
        {me?.role === 'freelancer' && (
          <button onClick={toggleSave} className="rounded-full border border-slate-200 p-2 hover:bg-slate-50" aria-label={saved ? 'Unsave job' : 'Save job'}>
            <Heart className={`h-4 w-4 ${saved ? 'fill-brand-600 text-brand-600' : 'text-slate-500'}`} />
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-slate-600">
        <span className="font-medium text-slate-800">{job.budget_type === 'hourly' ? 'Hourly' : 'Fixed price'}: {budget(job)}</span>
        {' · '}{LEVELS[job.experience_level]}{job.duration && ` · ${job.duration}`}
      </p>
      <p className="mt-3 line-clamp-3 text-sm text-slate-700">{job.description}</p>
      <div className="mt-3"><Skills list={job.skills} max={6} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span>{job.category}</span>
        {job.proposals_count != null && <span>Proposals: {job.proposals_count}</span>}
        {job.client_country && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{job.client_country}</span>}
      </div>
    </Link>
  );
}
