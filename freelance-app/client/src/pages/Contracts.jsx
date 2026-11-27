import { useState } from 'react';
import { FileSignature, MessageSquare, Plus, ShieldCheck, Clock, AlertTriangle } from 'lucide-react';
import { api, money, date, ago } from '../api.js';
import { Link, navigate } from '../router.jsx';
import { useApp, useApi, useAction, Loadable, Empty, Badge, PageTitle, Avatar, Modal, Field, StarInput, Stars, Prose } from '../ui.jsx';

export function Contracts() {
  const { me } = useApp();
  const q = useApi('/contracts');
  return (
    <div>
      <PageTitle>Contracts</PageTitle>
      <Loadable q={q}>
        {(list) => (list.length === 0 ? (
          <Empty icon={FileSignature} title="No contracts yet">
            {me.role === 'client' ? 'Hire a freelancer from your job proposals to start a contract.' : 'When a client hires you, the contract appears here.'}
          </Empty>
        ) : (
          <div className="space-y-3">
            {list.map((k) => (
              <Link key={k.id} to={`/contracts/${k.id}`} className="card flex flex-wrap items-center justify-between gap-4 p-5 transition hover:border-brand-300">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><p className="font-semibold text-slate-900">{k.title}</p><Badge status={k.status} /></div>
                  <p className="mt-1 text-sm text-slate-500">
                    {me.id === k.client_id ? `Freelancer: ${k.freelancer_name}` : `Client: ${k.client_name}`} · {k.type === 'hourly' ? `${money(k.rate_cents)}/hr` : `Fixed ${money(k.rate_cents)}`} · Started {date(k.created_at)}
                  </p>
                  {k.awaiting_review > 0 && <p className="mt-1 text-xs font-semibold text-amber-700">{me.id === k.client_id ? 'Work submitted — waiting for your review' : 'Waiting for client review'}</p>}
                </div>
                <div className="flex gap-6 text-right text-sm">
                  <div><p className="font-bold">{money(k.escrow_cents)}</p><p className="text-xs text-slate-500">In escrow</p></div>
                  <div><p className="font-bold">{money(k.paid_cents)}</p><p className="text-xs text-slate-500">Paid</p></div>
                </div>
              </Link>
            ))}
          </div>
        ))}
      </Loadable>
    </div>
  );
}

export function ContractDetail({ params }) {
  const q = useApi(`/contracts/${params.id}`);
  return <Loadable q={q}>{(d) => <View d={d} reload={q.reload} />}</Loadable>;
}

function View({ d, reload }) {
  const { me, refreshMe, meta } = useApp();
  const { contract: k, client, freelancer, milestones, totals, reviews, disputes, role } = d;
  const isClient = role === 'client';
  const isFreelancer = role === 'freelancer';
  const otherUser = isClient ? freelancer : client;
  const [run, busy] = useAction();
  const [modal, setModal] = useState(null); // {type, milestone}
  const active = k.status === 'active';
  const done = () => { setModal(null); reload(); refreshMe(); };
  const act = (m, action, msg, body = {}) => run(() => api.post(`/milestones/${m.id}/${action}`, body), msg).then((r) => r && done());

  const message = () => run(async () => {
    const { id } = d.conversation_id ? { id: d.conversation_id } : await api.post('/conversations', { user_id: otherUser.id, job_id: k.job_id });
    navigate(`/messages/${id}`);
  });
  const end = () => window.confirm('End this contract? Unfunded milestones will be cancelled. This cannot be undone.') &&
    run(() => api.post(`/contracts/${k.id}/end`), 'Contract ended.').then((r) => r && done());

  const myReview = reviews.find((r) => r.reviewer_id === me.id);
  const theirReview = reviews.find((r) => r.reviewer_id !== me.id);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        <section className="card p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2"><Badge status={k.status} /><span className="text-sm text-slate-500">{k.type === 'hourly' ? `Hourly · ${money(k.rate_cents)}/hr` : 'Fixed price'} · Started {date(k.created_at)}</span></div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{k.title}</h1>
          <Link to={`/jobs/${k.job_id}`} className="link text-sm">View original job</Link>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Total label="In escrow" value={totals.escrow} highlight />
            <Total label="Paid" value={totals.paid} />
            <Total label="Not funded" value={totals.pending} />
            <Total label="Refunded" value={totals.refunded} />
          </div>
        </section>

        <section className="card p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{k.type === 'hourly' ? 'Hours & payments' : 'Milestones'}</h2>
            {active && (
              <div className="flex gap-2">
                {isFreelancer && k.type === 'hourly' && <button className="btn-primary btn-sm" onClick={() => setModal({ type: 'hours' })}><Clock className="h-4 w-4" />Log hours</button>}
                {(isClient || (isFreelancer && k.type === 'fixed')) && (
                  <button className="btn-secondary btn-sm" onClick={() => setModal({ type: 'milestone' })}><Plus className="h-4 w-4" />{isClient ? 'Add milestone' : 'Request milestone'}</button>
                )}
              </div>
            )}
          </div>
          {milestones.length === 0 ? <p className="text-sm text-slate-500">{k.type === 'hourly' ? 'No hours logged yet.' : 'No milestones yet.'}</p> : (
            <ol className="space-y-3">
              {milestones.map((m, i) => (
                <li key={m.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{k.type === 'fixed' && `${i + 1}. `}{m.title}</p>
                      <p className="text-xs text-slate-500">{m.due_date && `Due ${date(m.due_date)} · `}Updated {ago(m.updated_at)}</p>
                    </div>
                    <div className="flex items-center gap-3"><span className="font-bold">{money(m.amount_cents)}</span><Badge status={m.status} /></div>
                  </div>
                  {m.submission_note && <Prose className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">{m.submission_note}</Prose>}
                  <MilestoneActions m={m} />
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 flex items-start gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand-600" />
            Funded money is held in escrow. It goes to the freelancer only when the client releases it (a {meta.feePercent}% service fee is taken from the freelancer's payment).
          </p>
        </section>

        {disputes.length > 0 && (
          <section className="card border-red-200 p-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><AlertTriangle className="h-5 w-5 text-red-600" />Disputes</h2>
            {disputes.map((x) => (
              <div key={x.id} className="border-t border-slate-100 py-3 text-sm first:border-0 first:pt-0">
                <div className="flex items-center gap-2"><Badge status={x.status} /><span className="text-slate-500">{date(x.created_at)}</span></div>
                <p className="mt-1">{x.reason}</p>
                {x.status === 'resolved' && <p className="mt-1 font-medium">Decision: {money(x.freelancer_share_cents)} to the freelancer. {x.admin_note}</p>}
              </div>
            ))}
          </section>
        )}

        {!active && role !== 'admin' && (
          <section className="card p-6">
            <h2 className="mb-3 text-lg font-bold">Feedback</h2>
            {myReview ? (
              <div className="text-sm"><p className="text-slate-500">Your feedback</p><Stars value={myReview.rating} /><p className="mt-1">{myReview.comment}</p></div>
            ) : <ReviewForm k={k} other={otherUser} onDone={done} />}
            {theirReview && myReview && (
              <div className="mt-4 border-t border-slate-100 pt-4 text-sm"><p className="text-slate-500">{otherUser.name}'s feedback to you</p><Stars value={theirReview.rating} /><p className="mt-1">{theirReview.comment}</p></div>
            )}
            {theirReview && !myReview && <p className="mt-3 text-xs text-slate-500">{otherUser.name} left feedback. Leave yours to see it.</p>}
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <div className="card p-5">
          <p className="mb-3 text-sm font-bold">{isClient ? 'Freelancer' : isFreelancer ? 'Client' : 'Parties'}</p>
          {(role === 'admin' ? [client, freelancer] : [otherUser]).map((u) => (
            <Link key={u.id} to={`/users/${u.id}`} className="mb-2 flex items-center gap-3">
              <Avatar user={u} /><div><p className="font-semibold">{u.name}</p><p className="text-xs text-slate-500">{u.title || u.company}</p></div>
            </Link>
          ))}
          {role !== 'admin' && <button className="btn-secondary mt-2 w-full" onClick={message} disabled={busy}><MessageSquare className="h-4 w-4" />Messages</button>}
        </div>
        {active && role !== 'admin' && (
          <div className="card p-5 text-sm">
            <p className="text-slate-600">Finished working together? End the contract once every funded milestone is paid or refunded.</p>
            <button className="btn-danger mt-3 w-full" onClick={end} disabled={busy}>End contract</button>
          </div>
        )}
      </aside>

      {modal?.type === 'milestone' && <MilestoneModal k={k} isClient={isClient} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'hours' && <HoursModal k={k} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'submit' && <NoteModal title="Submit work" label="Message to the client" hint="Describe what you delivered and where to find it (links to files, demo, etc.)." button="Submit work" onClose={() => setModal(null)} onSave={(note) => act(modal.m, 'submit', 'Work submitted.', { note })} />}
      {modal?.type === 'changes' && <NoteModal title="Request changes" label="What should be changed?" button="Send request" onClose={() => setModal(null)} onSave={(note) => act(modal.m, 'request-changes', 'Change request sent.', { note })} />}
      {modal?.type === 'dispute' && <NoteModal title="Open a dispute" label="Explain the problem" hint="Our team will review the contract and messages, then decide how the escrow is split. Try to solve it with the other person first." button="Open dispute" min={20} onClose={() => setModal(null)} onSave={(reason) => act(modal.m, 'dispute', 'Dispute opened.', { reason })} />}
    </div>
  );

  function MilestoneActions({ m }) {
    if (!active && m.status !== 'disputed') return null;
    const b = [];
    if (isClient) {
      if (m.status === 'pending') {
        b.push(<button key="f" className="btn-primary btn-sm" disabled={busy} onClick={() => act(m, k.type === 'hourly' ? 'pay' : 'fund', k.type === 'hourly' ? 'Payment sent.' : 'Milestone funded.')}>{k.type === 'hourly' ? `Approve & pay ${money(m.amount_cents)}` : `Fund ${money(m.amount_cents)}`}</button>);
        b.push(<button key="c" className="btn-ghost btn-sm" disabled={busy} onClick={() => act(m, 'cancel', 'Milestone cancelled.')}>Cancel</button>);
      }
      if (['funded', 'submitted'].includes(m.status)) {
        b.push(<button key="r" className="btn-primary btn-sm" disabled={busy} onClick={() => window.confirm(`Release ${money(m.amount_cents)} to ${freelancer.name}? This cannot be undone.`) && act(m, 'release', 'Payment released.')}>Approve & release</button>);
        if (m.status === 'submitted') b.push(<button key="ch" className="btn-secondary btn-sm" onClick={() => setModal({ type: 'changes', m })}>Request changes</button>);
        b.push(<button key="d" className="btn-ghost btn-sm text-red-600" onClick={() => setModal({ type: 'dispute', m })}>Dispute</button>);
      }
    }
    if (isFreelancer) {
      if (m.status === 'pending') {
        b.push(<span key="w" className="text-xs text-slate-500">Waiting for the client to {k.type === 'hourly' ? 'approve and pay' : 'fund'}. Don't start before it is funded.</span>);
        b.push(<button key="c" className="btn-ghost btn-sm" disabled={busy} onClick={() => act(m, 'cancel', 'Cancelled.')}>Cancel</button>);
      }
      if (m.status === 'funded') b.push(<button key="s" className="btn-primary btn-sm" onClick={() => setModal({ type: 'submit', m })}>Submit work</button>);
      if (m.status === 'submitted') b.push(<span key="w" className="text-xs text-slate-500">Waiting for the client to review.</span>);
      if (['funded', 'submitted'].includes(m.status)) {
        b.push(<button key="rf" className="btn-ghost btn-sm" disabled={busy} onClick={() => window.confirm('Give this money back to the client?') && act(m, 'refund', 'Refunded to client.')}>Refund</button>);
        b.push(<button key="d" className="btn-ghost btn-sm text-red-600" onClick={() => setModal({ type: 'dispute', m })}>Dispute</button>);
      }
    }
    if (m.status === 'disputed') b.push(<span key="dp" className="text-xs font-medium text-red-700">Under review by our team.</span>);
    return b.length ? <div className="mt-3 flex flex-wrap items-center gap-2">{b}</div> : null;
  }
}

const Total = ({ label, value, highlight }) => (
  <div className={`rounded-xl p-3 ${highlight ? 'bg-brand-50' : 'bg-slate-50'}`}>
    <p className="text-xs text-slate-500">{label}</p>
    <p className={`text-lg font-bold ${highlight ? 'text-brand-800' : ''}`}>{money(value)}</p>
  </div>
);

function MilestoneModal({ k, isClient, onClose, onDone }) {
  const { me } = useApp();
  const [run, busy] = useAction();
  const [form, setForm] = useState({ title: '', amount: '', due_date: '', fund: isClient });
  return (
    <Modal title={isClient ? 'Add a milestone' : 'Request a new milestone'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/contracts/${k.id}/milestones`, form), 'Milestone added.').then((r) => r && onDone()); }}>
        <Field label="Title"><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (USD)"><input className="input" type="number" min="1" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Due date"><input className="input" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
        </div>
        {isClient && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-brand-600" checked={form.fund} onChange={(e) => setForm({ ...form, fund: e.target.checked })} />
            Fund it now from my wallet ({money(me.balance_cents)} available)
          </label>
        )}
        {!isClient && <p className="text-xs text-slate-500">The client will be asked to fund this milestone.</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  );
}

function HoursModal({ k, onClose, onDone }) {
  const [run, busy] = useAction();
  const [form, setForm] = useState({ hours: '', note: '' });
  const amount = Math.round((Number(form.hours) || 0) * k.rate_cents);
  return (
    <Modal title="Log hours" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/contracts/${k.id}/hours`, form), 'Hours sent to the client.').then((r) => r && onDone()); }}>
        <Field label="Hours worked" hint={`At ${money(k.rate_cents)}/hr = ${money(amount)}`}><input className="input" type="number" min="0.25" max="80" step="0.25" required value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></Field>
        <Field label="What did you work on?"><textarea className="input min-h-[120px]" required value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>Send for payment</button></div>
      </form>
    </Modal>
  );
}

function NoteModal({ title, label, hint, button, min = 1, onClose, onSave }) {
  const [text, setText] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(text); }}>
        <Field label={label} hint={hint}><textarea className="input min-h-[140px]" required minLength={min} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary">{button}</button></div>
      </form>
    </Modal>
  );
}

function ReviewForm({ k, other, onDone }) {
  const [run, busy] = useAction();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/contracts/${k.id}/review`, { rating, comment }), 'Thanks for your feedback!').then((r) => r && onDone()); }}>
      <p className="text-sm text-slate-600">How was working with {other.name}?</p>
      <StarInput value={rating} onChange={setRating} />
      <textarea className="input" placeholder="Share your experience (shown on their profile)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn-primary btn-sm" disabled={busy}>Submit feedback</button>
    </form>
  );
}
