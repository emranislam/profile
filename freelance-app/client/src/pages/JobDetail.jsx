import { useState } from 'react';
import { MapPin, Clock, Award, Heart, MessageSquare, Plus, Trash2, Pencil } from 'lucide-react';
import { api, budget, ago, money, date } from '../api.js';
import { Link, navigate } from '../router.jsx';
import { useApp, useApi, useAction, Loadable, Avatar, Stars, Badge, Modal, Field, Skills, Prose, Empty } from '../ui.jsx';

const LEVELS = { entry: 'Entry level', intermediate: 'Intermediate', expert: 'Expert' };

export default function JobDetail({ params }) {
  const q = useApi(`/jobs/${params.id}`);
  return <Loadable q={q}>{(d) => <View d={d} reload={q.reload} />}</Loadable>;
}

function View({ d, reload }) {
  const { me } = useApp();
  const { job, client, isOwner } = d;
  const [run, busy] = useAction();
  const [saved, setSaved] = useState(d.saved);

  const close = () => window.confirm('Close this job? No new proposals will be accepted.') &&
    run(() => api.post(`/jobs/${job.id}/close`), 'Job closed.').then(reload);
  const toggleSave = () => run(async () => {
    if (saved) await api.del(`/jobs/${job.id}/save`); else await api.post(`/jobs/${job.id}/save`);
    setSaved(!saved);
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        <article className="card p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            {job.status !== 'open' && <Badge status={job.status} />}
            <span className="text-sm text-slate-500">{job.category} · Posted {ago(job.created_at)}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{job.title}</h1>
          <div className="mt-5 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <Info label={job.budget_type === 'hourly' ? 'Hourly rate' : 'Fixed budget'} value={budget(job)} />
            <Info label="Experience" value={LEVELS[job.experience_level]} icon={Award} />
            {job.duration && <Info label="Duration" value={job.duration} icon={Clock} />}
          </div>
          <Prose className="mt-6">{job.description}</Prose>
          {job.skills.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-bold">Skills needed</p>
              <Skills list={job.skills} />
            </div>
          )}
          <p className="mt-6 text-sm text-slate-500">Proposals: {d.proposals_count}</p>
        </article>

        {isOwner && <ProposalList d={d} reload={reload} />}
        {me?.role === 'freelancer' && <FreelancerBox d={d} reload={reload} />}
      </div>

      <aside className="space-y-4">
        {!me && (
          <div className="card p-5">
            <p className="text-sm text-slate-600">Want to apply for this job?</p>
            <Link to={`/signup?role=freelancer&next=/jobs/${job.id}`} className="btn-primary mt-3 w-full">Sign up to apply</Link>
            <Link to={`/login?next=/jobs/${job.id}`} className="btn-ghost mt-2 w-full">Log in</Link>
          </div>
        )}
        {isOwner && (
          <div className="card space-y-2 p-5">
            {job.status === 'open' && <Link to={`/jobs/${job.id}/edit`} className="btn-secondary w-full"><Pencil className="h-4 w-4" />Edit job</Link>}
            {['open', 'in_progress'].includes(job.status) && <button className="btn-ghost w-full" disabled={busy} onClick={close}>Close job</button>}
          </div>
        )}
        {me?.role === 'freelancer' && (
          <button onClick={toggleSave} disabled={busy} className="btn-secondary w-full">
            <Heart className={`h-4 w-4 ${saved ? 'fill-brand-600' : ''}`} />{saved ? 'Saved' : 'Save job'}
          </button>
        )}
        <div className="card p-5">
          <p className="mb-3 text-sm font-bold">About the client</p>
          <Link to={`/users/${client.id}`} className="flex items-center gap-3">
            <Avatar user={client} />
            <div>
              <p className="font-semibold hover:text-brand-700">{client.name}</p>
              {client.company && <p className="text-xs text-slate-500">{client.company}</p>}
            </div>
          </Link>
          <div className="mt-4 space-y-2 text-sm text-slate-600">
            <Stars value={client.stats.rating} count={client.stats.reviews} />
            {client.country && <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{client.country}</p>}
            <p>{client.stats.jobs_posted} job{client.stats.jobs_posted === 1 ? '' : 's'} posted · {client.stats.contracts} hire{client.stats.contracts === 1 ? '' : 's'}</p>
            <p>{money(client.stats.spent_cents)} total spent</p>
            <p className="text-xs text-slate-500">Member since {date(client.created_at)}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}

const Info = ({ label, value }) => (
  <div>
    <p className="text-xs text-slate-500">{label}</p>
    <p className="font-semibold text-slate-800">{value}</p>
  </div>
);

function FreelancerBox({ d, reload }) {
  const { me, meta } = useApp();
  const { job, myProposal: p } = d;
  const [run, busy] = useAction();
  const [form, setForm] = useState({ cover_letter: '', bid: (job.budget_max_cents / 100).toString(), duration: '' });

  const message = () => run(async () => {
    const { id } = await api.post('/conversations', { user_id: job.client_id, job_id: job.id });
    navigate(`/messages/${id}`);
  });

  if (p && p.status !== 'withdrawn') {
    return (
      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Your proposal</h2>
          <Badge status={p.status} />
        </div>
        <p className="mt-2 text-sm text-slate-600">Sent {ago(p.created_at)} · Bid {money(p.bid_cents)}{job.budget_type === 'hourly' ? '/hr' : ''}{p.duration && ` · ${p.duration}`}</p>
        <Prose className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">{p.cover_letter}</Prose>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-secondary btn-sm" onClick={message} disabled={busy}><MessageSquare className="h-4 w-4" />Message client</button>
          {['submitted', 'shortlisted'].includes(p.status) && (
            <button className="btn-ghost btn-sm" disabled={busy}
              onClick={() => window.confirm('Withdraw this proposal?') && run(() => api.post(`/proposals/${p.id}/withdraw`), 'Proposal withdrawn.').then(reload)}>
              Withdraw
            </button>
          )}
        </div>
      </div>
    );
  }
  if (job.status !== 'open') return null;
  if (!me.title) {
    return (
      <div className="card p-6">
        <h2 className="text-lg font-bold">Complete your profile first</h2>
        <p className="mt-1 text-sm text-slate-600">Clients look at your title, skills and rate before hiring. Add them to send proposals.</p>
        <Link to={`/profile?next=/jobs/${job.id}`} className="btn-primary mt-4">Complete profile</Link>
      </div>
    );
  }
  const bidCents = Math.round(Number(form.bid) * 100) || 0;
  const fee = Math.round((bidCents * meta.feePercent) / 100);
  return (
    <form className="card space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/jobs/${job.id}/proposals`, form), 'Proposal sent!').then(reload); }}>
      <h2 className="text-lg font-bold">Send a proposal</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={job.budget_type === 'hourly' ? 'Your hourly rate (USD)' : 'Your bid (USD)'} hint={bidCents ? `You'll receive ${money(bidCents - fee)} after the ${meta.feePercent}% service fee.` : ''}>
          <input className="input" type="number" min="1" step="0.01" required value={form.bid} onChange={(e) => setForm({ ...form, bid: e.target.value })} />
        </Field>
        <Field label="How long will it take?">
          <select className="input" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })}>
            <option value="">Select</option>
            {['Less than 1 week', '1 to 2 weeks', '2 to 4 weeks', '1 to 3 months', 'More than 3 months', 'Ongoing'].map((o) => <option key={o}>{o}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Cover letter" hint={`${form.cover_letter.trim().length}/50 characters minimum. Explain why you're a great fit and how you'd approach the work.`}>
        <textarea className="input min-h-[180px]" required minLength={50} value={form.cover_letter} onChange={(e) => setForm({ ...form, cover_letter: e.target.value })} />
      </Field>
      <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send proposal'}</button>
    </form>
  );
}

function ProposalList({ d, reload }) {
  const { job, proposals } = d;
  const [run, busy] = useAction();
  const [hiring, setHiring] = useState(null);
  const message = (p) => run(async () => {
    const { id } = await api.post('/conversations', { user_id: p.freelancer_id, job_id: job.id });
    navigate(`/messages/${id}`);
  });
  const act = (p, action, msg) => run(() => api.post(`/proposals/${p.id}/${action}`), msg).then(reload);

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Proposals ({proposals.length})</h2>
      {proposals.length === 0 ? <Empty title="No proposals yet">Freelancers will see your job in search. Check back soon.</Empty> : (
        <div className="space-y-3">
          {proposals.map((p) => (
            <div key={p.id} className={`card p-5 ${p.status === 'declined' ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Link to={`/users/${p.freelancer_id}`} className="flex items-center gap-3">
                  <Avatar user={p} size={48} />
                  <div>
                    <p className="font-semibold hover:text-brand-700">{p.name}</p>
                    <p className="text-sm text-slate-600">{p.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                      <Stars value={p.rating} count={p.reviews} size={12} />
                      {p.country && <span>{p.country}</span>}
                    </div>
                  </div>
                </Link>
                <div className="text-right">
                  <p className="text-lg font-bold">{money(p.bid_cents)}{job.budget_type === 'hourly' && <span className="text-sm font-normal">/hr</span>}</p>
                  {p.duration && <p className="text-xs text-slate-500">{p.duration}</p>}
                  {p.status !== 'submitted' && <div className="mt-1"><Badge status={p.status} /></div>}
                </div>
              </div>
              <Prose className="mt-4 text-sm">{p.cover_letter}</Prose>
              {p.skills.length > 0 && <div className="mt-3"><Skills list={p.skills} max={6} /></div>}
              <div className="mt-4 flex flex-wrap gap-2">
                {p.status === 'hired' && p.contract_id && <Link to={`/contracts/${p.contract_id}`} className="btn-primary btn-sm">Open contract</Link>}
                {['submitted', 'shortlisted'].includes(p.status) && job.status === 'open' && (
                  <button className="btn-primary btn-sm" onClick={() => setHiring(p)}>Hire</button>
                )}
                <button className="btn-secondary btn-sm" disabled={busy} onClick={() => message(p)}><MessageSquare className="h-4 w-4" />Message</button>
                {p.status === 'submitted' && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => act(p, 'shortlist', 'Added to shortlist.')}>Shortlist</button>}
                {['submitted', 'shortlisted'].includes(p.status) && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => act(p, 'decline', 'Proposal declined.')}>Decline</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {hiring && <HireModal job={job} proposal={hiring} onClose={() => setHiring(null)} />}
    </section>
  );
}

function HireModal({ job, proposal, onClose }) {
  const { me, refreshMe } = useApp();
  const [run, busy] = useAction();
  const hourly = job.budget_type === 'hourly';
  const [title, setTitle] = useState(job.title);
  const [rate, setRate] = useState(String(proposal.bid_cents / 100));
  const [milestones, setMilestones] = useState([{ title: 'Project delivery', amount: String(proposal.bid_cents / 100), due_date: '' }]);
  const [fundFirst, setFundFirst] = useState(true);
  const first = Math.round(Number(milestones[0]?.amount || 0) * 100);
  const total = milestones.reduce((s, m) => s + Math.round(Number(m.amount || 0) * 100), 0);
  const short = !hourly && fundFirst && first > me.balance_cents;

  const setM = (i, patch) => setMilestones(milestones.map((m, j) => (i === j ? { ...m, ...patch } : m)));
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const { contract_id } = await api.post(`/proposals/${proposal.id}/hire`, hourly ? { title, rate } : { title, milestones, fund_first: fundFirst });
      refreshMe();
      navigate(`/contracts/${contract_id}`);
    }, `You hired ${proposal.name}!`);
  };

  return (
    <Modal title={`Hire ${proposal.name}`} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Contract title"><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        {hourly ? (
          <Field label="Hourly rate (USD)" hint="The freelancer logs hours; you approve and pay them from your wallet.">
            <input className="input" type="number" min="1" step="0.01" required value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
        ) : (
          <div>
            <p className="label">Milestones</p>
            <p className="mb-3 text-xs text-slate-500">Split the project into parts. You fund each part into escrow and release it when you approve the work.</p>
            <div className="space-y-2">
              {milestones.map((m, i) => (
                <div key={i} className="grid grid-cols-[1fr_110px_auto] gap-2 sm:grid-cols-[1fr_110px_150px_auto]">
                  <input className="input" placeholder={`Milestone ${i + 1}`} required value={m.title} onChange={(e) => setM(i, { title: e.target.value })} />
                  <input className="input" type="number" min="1" step="0.01" placeholder="$" required value={m.amount} onChange={(e) => setM(i, { amount: e.target.value })} />
                  <input className="input hidden sm:block" type="date" value={m.due_date} onChange={(e) => setM(i, { due_date: e.target.value })} aria-label="Due date" />
                  <button type="button" className="btn-ghost px-2" disabled={milestones.length === 1} onClick={() => setMilestones(milestones.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
            <button type="button" className="link mt-2 inline-flex items-center gap-1 text-sm" onClick={() => setMilestones([...milestones, { title: '', amount: '', due_date: '' }])}><Plus className="h-4 w-4" />Add milestone</button>
            <p className="mt-3 text-sm">Total: <b>{money(total)}</b></p>
            <label className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm">
              <input type="checkbox" className="mt-0.5 accent-brand-600" checked={fundFirst} onChange={(e) => setFundFirst(e.target.checked)} />
              <span>Fund the first milestone now ({money(first)}) so the freelancer can start. Your wallet: <b>{money(me.balance_cents)}</b></span>
            </label>
            {short && <p className="mt-2 text-sm text-red-600">Not enough balance. <Link to="/wallet" className="link">Add funds</Link> or untick the box and fund it later.</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || short}>{busy ? 'Hiring…' : 'Hire and start contract'}</button>
        </div>
      </form>
    </Modal>
  );
}
