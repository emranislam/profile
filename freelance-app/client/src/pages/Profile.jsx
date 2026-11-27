import { MapPin, MessageSquare, ExternalLink, Pencil, Briefcase } from 'lucide-react';
import { api, money, date, budget } from '../api.js';
import { Link, navigate } from '../router.jsx';
import { useApp, useApi, useAction, Loadable, Avatar, Stars, Skills, Prose } from '../ui.jsx';

export default function Profile({ params }) {
  const q = useApi(`/users/${params.id}`);
  return <Loadable q={q}>{(d) => <View d={d} />}</Loadable>;
}

function View({ d }) {
  const { me } = useApp();
  const { user: u, stats, portfolio, reviews, openJobs } = d;
  const [run, busy] = useAction();
  const isMe = me?.id === u.id;
  const freelancer = u.role === 'freelancer';
  const message = () => run(async () => {
    const { id } = await api.post('/conversations', { user_id: u.id });
    navigate(`/messages/${id}`);
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        <section className="card p-6 sm:p-8">
          <div className="flex flex-wrap items-start gap-5">
            <Avatar user={u} size={88} />
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold text-slate-900">{u.name}</h1>
              {u.title && <p className="mt-1 text-lg text-slate-700">{u.title}</p>}
              {!freelancer && u.company && <p className="mt-1 text-slate-600">{u.company}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                {u.country && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{u.country}</span>}
                <Stars value={stats.rating} count={stats.reviews} />
              </div>
            </div>
            <div className="flex gap-2">
              {isMe && <Link to="/profile" className="btn-secondary btn-sm"><Pencil className="h-4 w-4" />Edit profile</Link>}
              {me?.role === 'client' && freelancer && <button className="btn-primary btn-sm" onClick={message} disabled={busy}><MessageSquare className="h-4 w-4" />Message</button>}
            </div>
          </div>
          {u.bio && <Prose className="mt-6">{u.bio}</Prose>}
          {u.skills.length > 0 && <div className="mt-6"><p className="mb-2 text-sm font-bold">Skills</p><Skills list={u.skills} /></div>}
        </section>

        {freelancer && (
          <section className="card p-6">
            <h2 className="mb-4 text-lg font-bold">Portfolio</h2>
            {portfolio.length === 0 ? <p className="text-sm text-slate-500">No portfolio items yet.</p> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {portfolio.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-4">
                    <p className="font-semibold">{p.title}</p>
                    {p.description && <p className="mt-1 text-sm text-slate-600">{p.description}</p>}
                    {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="link mt-2 inline-flex items-center gap-1 text-sm">View project<ExternalLink className="h-3.5 w-3.5" /></a>}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {!freelancer && openJobs.length > 0 && (
          <section className="card p-6">
            <h2 className="mb-4 text-lg font-bold">Open jobs</h2>
            <div className="divide-y divide-slate-100">
              {openJobs.map((j) => (
                <Link key={j.id} to={`/jobs/${j.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-brand-700">
                  <span className="flex items-center gap-2 font-medium"><Briefcase className="h-4 w-4 text-slate-400" />{j.title}</span>
                  <span className="text-sm text-slate-500">{budget(j)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="card p-6">
          <h2 className="mb-4 text-lg font-bold">Reviews ({reviews.length})</h2>
          {reviews.length === 0 ? <p className="text-sm text-slate-500">No reviews yet.</p> : (
            <div className="divide-y divide-slate-100">
              {reviews.map((r) => (
                <div key={r.id} className="py-4 first:pt-0">
                  <p className="font-semibold">{r.contract_title}</p>
                  <div className="mt-1 flex items-center gap-3 text-sm"><Stars value={r.rating} size={13} /><span className="text-slate-500">{date(r.created_at)}</span></div>
                  {r.comment && <p className="mt-2 text-sm italic text-slate-700">“{r.comment}”</p>}
                  <p className="mt-1 text-xs text-slate-500">— {r.reviewer_name}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <aside className="card h-fit space-y-4 p-5 text-sm">
        {freelancer && u.hourly_rate_cents > 0 && <Stat label="Hourly rate" value={`${money(u.hourly_rate_cents)}/hr`} />}
        {freelancer ? (
          <>
            <Stat label="Total earned" value={money(stats.earned_cents)} />
            <Stat label="Jobs completed" value={stats.completed} />
            <Stat label="Active contracts" value={stats.active} />
          </>
        ) : (
          <>
            <Stat label="Jobs posted" value={stats.jobs_posted} />
            <Stat label="Hires" value={stats.contracts} />
            <Stat label="Total spent" value={money(stats.spent_cents)} />
          </>
        )}
        <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">Member since {date(u.created_at)}</p>
      </aside>
    </div>
  );
}

const Stat = ({ label, value }) => (
  <div className="flex items-center justify-between"><span className="text-slate-500">{label}</span><span className="font-bold text-slate-900">{value}</span></div>
);
