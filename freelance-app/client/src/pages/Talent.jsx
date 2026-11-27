import { useEffect, useState } from 'react';
import { Search, Users, MapPin } from 'lucide-react';
import { money } from '../api.js';
import { Link, navigate, query } from '../router.jsx';
import { useApi, Loadable, Empty, Pager, Avatar, Stars, Skills } from '../ui.jsx';

export default function Talent({ search }) {
  const params = query(search);
  const q = useApi(`/freelancers?${new URLSearchParams(params)}`);
  const [text, setText] = useState(params.q || '');
  useEffect(() => setText(params.q || ''), [params.q]);
  const set = (patch) => {
    const next = { ...params, ...patch };
    if (!('page' in patch)) delete next.page;
    Object.keys(next).forEach((k) => !next[k] && delete next[k]);
    const s = new URLSearchParams(next).toString();
    navigate(`/talent${s ? `?${s}` : ''}`);
  };

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold tracking-tight sm:text-3xl">Find talent</h1>
      <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="mb-6 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input className="input rounded-full py-3 pl-11" placeholder="Search by skill, title or name" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <select className="input w-auto rounded-full" value={params.max_rate || ''} onChange={(e) => set({ max_rate: e.target.value })} aria-label="Hourly rate">
          <option value="">Any rate</option>
          <option value="10">Up to $10/hr</option>
          <option value="25">Up to $25/hr</option>
          <option value="50">Up to $50/hr</option>
        </select>
        <button className="btn-primary">Search</button>
      </form>
      <Loadable q={q}>
        {(data) => (
          <>
            <p className="mb-3 text-sm text-slate-600">{data.total} freelancer{data.total === 1 ? '' : 's'}</p>
            {data.items.length === 0 ? <Empty icon={Users} title="No freelancers found">Try a different skill or keyword.</Empty> : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((f) => (
                  <Link key={f.id} to={`/users/${f.id}`} className="card flex flex-col p-5 transition hover:border-brand-300 hover:shadow-sm">
                    <div className="flex items-center gap-3">
                      <Avatar user={f} size={52} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{f.name}</p>
                        {f.country && <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3" />{f.country}</p>}
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm font-medium text-slate-800">{f.title || 'Freelancer'}</p>
                    <div className="mt-2 flex items-center justify-between text-sm">
                      <Stars value={f.rating} count={f.reviews} size={12} />
                      {f.hourly_rate_cents > 0 && <span className="font-semibold">{money(f.hourly_rate_cents)}/hr</span>}
                    </div>
                    <div className="mt-3"><Skills list={f.skills} max={4} /></div>
                  </Link>
                ))}
              </div>
            )}
            <Pager page={data.page} pages={data.pages} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </Loadable>
    </div>
  );
}
