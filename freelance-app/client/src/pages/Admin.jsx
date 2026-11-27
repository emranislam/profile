import { useState } from 'react';
import { api, money, date } from '../api.js';
import { Link } from '../router.jsx';
import { useApi, useAction, Loadable, PageTitle, Tabs, Badge, Modal, Field, Prose } from '../ui.jsx';

export default function Admin() {
  const stats = useApi('/admin/stats');
  const [tab, setTab] = useState('overview');
  const s = stats.data;
  const count = (n) => (n ? ` (${n})` : '');
  return (
    <div>
      <PageTitle>Admin</PageTitle>
      <Tabs value={tab} onChange={(t) => { setTab(t); stats.reload(); }} tabs={[
        ['overview', 'Overview'], ['payments', `Deposits${count(s?.pending_payments)}`], ['withdrawals', `Withdrawals${count(s?.pending_withdrawals)}`],
        ['disputes', `Disputes${count(s?.open_disputes)}`], ['users', 'Users'], ['jobs', 'Jobs'], ['revenue', 'Revenue'],
      ]} />
      {tab === 'overview' && <Loadable q={stats}>{(d) => <><Overview s={d} /><Backups s={d} onChange={stats.reload} /></>}</Loadable>}
      {tab === 'payments' && <Payments onChange={stats.reload} />}
      {tab === 'withdrawals' && <Withdrawals onChange={stats.reload} />}
      {tab === 'disputes' && <Disputes onChange={stats.reload} />}
      {tab === 'users' && <Users />}
      {tab === 'jobs' && <Jobs />}
      {tab === 'revenue' && <Revenue />}
    </div>
  );
}

function Overview({ s }) {
  const items = [
    ['Users', s.users, `${s.clients} clients · ${s.freelancers} freelancers`], ['Open jobs', s.open_jobs], ['Active contracts', s.active_contracts],
    ['Platform revenue', money(s.revenue_cents), 'Service fees earned'], ['Money in escrow', money(s.escrow_cents)], ['User wallets', money(s.wallets_cents), 'Owed to users'],
    ['Paid out', money(s.paid_out_cents), 'Withdrawals sent'], ['Waiting for you', s.pending_payments + s.pending_withdrawals + s.open_disputes, 'Deposits, withdrawals, disputes'],
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(([l, v, sub]) => (
        <div key={l} className="card p-5"><p className="text-sm text-slate-500">{l}</p><p className="mt-1 text-2xl font-bold">{v}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
      ))}
    </div>
  );
}

function Backups({ s, onChange }) {
  const [run, busy] = useAction();
  const b = s.backup;
  const last = s.last_backup;
  const auto = b.email || b.folder;
  return (
    <section className="card mt-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Backups</h2>
          <p className="mt-1 text-sm text-slate-600">
            Database: <b>{b.database === 'mysql' ? 'MySQL' : 'SQLite'}</b> ·
            Automatic nightly backup: <b className={auto ? 'text-brand-700' : 'text-red-600'}>{auto ? `on (${[b.email && 'email', b.folder && 'folder'].filter(Boolean).join(' + ')})` : 'off'}</b> ·
            Encryption: <b className={b.encrypted ? 'text-brand-700' : 'text-amber-600'}>{b.encrypted ? 'on' : 'off'}</b>
          </p>
          <p className="mt-1 text-sm">
            {last ? (last.ok
              ? <span className="text-slate-600">Last automatic backup: {date(last.at)} ({last.done?.join(', ')})</span>
              : <span className="font-medium text-red-600">Last backup FAILED on {date(last.at)}: {last.error}</span>)
              : <span className="text-slate-500">No automatic backup has run yet.</span>}
          </p>
          {!auto && <p className="mt-2 text-xs text-slate-500">Turn on nightly email backups with the SMTP_* and BACKUP_EMAIL_TO settings (see the deploy guide).</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn-primary btn-sm" href="/api/admin/backup">Download backup</a>
          {auto && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(() => api.post('/admin/backup/run'), 'Backup done.').then(onChange)}>Back up now</button>}
        </div>
      </div>
    </section>
  );
}

function Table({ rows, cols, empty = 'Nothing here.' }) {
  if (!rows.length) return <p className="card p-6 text-sm text-slate-500">{empty}</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{cols.map(([h]) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r.id} className="align-top">{cols.map(([h, f]) => <td key={h} className="px-4 py-3">{f(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Payments({ onChange }) {
  const q = useApi('/admin/payments');
  const [run, busy] = useAction();
  const act = (p, action, body) => run(() => api.post(`/admin/payments/${p.id}/${action}`, body), 'Done.').then((r) => r && (q.reload(), onChange()));
  return (
    <Loadable q={q}>{(rows) => (
      <>
        <p className="mb-3 text-sm text-slate-600">Check each bKash/Nagad/bank deposit in your own account statement before approving. Card and demo deposits are completed automatically.</p>
        <Table rows={rows} empty="No deposits yet." cols={[
          ['Date', (p) => date(p.created_at)], ['User', (p) => <><p className="font-medium">{p.user_name}</p><p className="text-xs text-slate-500">{p.user_email}</p></>],
          ['Method', (p) => p.provider], ['TrxID / sender', (p) => <><p className="font-mono text-xs">{p.external_id}</p><p className="text-xs text-slate-500">{p.sender}</p></>],
          ['Amount', (p) => money(p.amount_cents)], ['Status', (p) => <Badge status={p.status} />],
          ['', (p) => (p.status === 'pending' && !['stripe', 'demo'].includes(p.provider) ? (
            <div className="flex gap-2">
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => window.confirm(`Approve ${money(p.amount_cents)} for ${p.user_name}?`) && act(p, 'approve', {})}>Approve</button>
              <button className="btn-danger btn-sm" disabled={busy} onClick={() => { const note = window.prompt('Reason (shown to the user):'); if (note !== null) act(p, 'reject', { note }); }}>Reject</button>
            </div>
          ) : <span className="text-xs text-slate-500">{p.admin_note}</span>)],
        ]} />
      </>
    )}</Loadable>
  );
}

function Withdrawals({ onChange }) {
  const q = useApi('/admin/withdrawals');
  const [run, busy] = useAction();
  const act = (w, action, note) => run(() => api.post(`/admin/withdrawals/${w.id}/${action}`, { note }), 'Done.').then((r) => r && (q.reload(), onChange()));
  return (
    <Loadable q={q}>{(rows) => (
      <>
        <p className="mb-3 text-sm text-slate-600">Send the money yourself (bKash, bank, PayPal…), then mark it paid with the transaction reference. Rejecting returns the money to the user's wallet.</p>
        <Table rows={rows} empty="No withdrawal requests." cols={[
          ['Date', (w) => date(w.created_at)], ['User', (w) => <><p className="font-medium">{w.user_name}</p><p className="text-xs text-slate-500">{w.user_email}</p></>],
          ['Send to', (w) => <><p className="font-medium">{w.method}</p><p className="whitespace-pre-line text-xs text-slate-600">{w.account_details}</p></>],
          ['Amount', (w) => <b>{money(w.amount_cents)}</b>], ['Status', (w) => <Badge status={w.status} />],
          ['', (w) => (w.status === 'pending' ? (
            <div className="flex gap-2">
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => { const note = window.prompt('Transaction reference (shown to the user):'); if (note !== null) act(w, 'paid', note); }}>Mark paid</button>
              <button className="btn-danger btn-sm" disabled={busy} onClick={() => { const note = window.prompt('Reason (shown to the user):'); if (note !== null) act(w, 'reject', note); }}>Reject</button>
            </div>
          ) : <span className="text-xs text-slate-500">{w.admin_note}</span>)],
        ]} />
      </>
    )}</Loadable>
  );
}

function Disputes({ onChange }) {
  const q = useApi('/admin/disputes');
  const [open, setOpen] = useState(null);
  return (
    <Loadable q={q}>{(rows) => (
      <>
        <Table rows={rows} empty="No disputes. 🎉" cols={[
          ['Opened', (d) => date(d.created_at)], ['Contract', (d) => <Link to={`/contracts/${d.contract_id}`} className="link">{d.contract_title}</Link>],
          ['Milestone', (d) => <>{d.milestone_title}<p className="font-semibold">{money(d.amount_cents)}</p></>],
          ['Parties', (d) => <p className="text-xs">Client: {d.client_name}<br />Freelancer: {d.freelancer_name}<br />Raised by: {d.raised_by_name}</p>],
          ['Status', (d) => <Badge status={d.status} />],
          ['', (d) => (d.status === 'open' ? <button className="btn-primary btn-sm" onClick={() => setOpen(d)}>Review</button> : <span className="text-xs text-slate-500">{money(d.freelancer_share_cents)} to freelancer</span>)],
        ]} />
        {open && <ResolveModal d={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); q.reload(); onChange(); }} />}
      </>
    )}</Loadable>
  );
}

function ResolveModal({ d, onClose, onDone }) {
  const [run, busy] = useAction();
  const [share, setShare] = useState(String(d.amount_cents / 200));
  const [note, setNote] = useState('');
  const cents = Math.round(Number(share) * 100) || 0;
  return (
    <Modal title={`Dispute: ${d.milestone_title}`} onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <div><p className="font-semibold">Reason from {d.raised_by_name}</p><Prose className="mt-1 rounded-lg bg-slate-50 p-3 text-sm">{d.reason}</Prose></div>
        {d.submission_note && <div><p className="font-semibold">Freelancer's delivery note</p><Prose className="mt-1 rounded-lg bg-slate-50 p-3 text-sm">{d.submission_note}</Prose></div>}
        <p>Open the <Link to={`/contracts/${d.contract_id}`} className="link">contract</Link> to see all milestones. Escrow: <b>{money(d.amount_cents)}</b>.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" onClick={() => setShare('0')}>Full refund to client</button>
          <button className="btn-ghost btn-sm" onClick={() => setShare(String(d.amount_cents / 200))}>50 / 50</button>
          <button className="btn-ghost btn-sm" onClick={() => setShare(String(d.amount_cents / 100))}>Full payment to freelancer</button>
        </div>
        <Field label="Amount to the freelancer (USD)" hint={`Client gets back ${money(Math.max(0, d.amount_cents - cents))}.`}>
          <input className="input" type="number" min="0" max={d.amount_cents / 100} step="0.01" value={share} onChange={(e) => setShare(e.target.value)} />
        </Field>
        <Field label="Decision note (shown to both)"><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy} onClick={() => run(() => api.post(`/admin/disputes/${d.id}/resolve`, { freelancer_amount: share, note }), 'Dispute resolved.').then((r) => r && onDone())}>Resolve dispute</button>
        </div>
      </div>
    </Modal>
  );
}

function Users() {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const q = useApi(`/admin/users?q=${encodeURIComponent(term)}`);
  const [run, busy] = useAction();
  const toggle = (u) => {
    const status = u.status === 'active' ? 'suspended' : 'active';
    if (window.confirm(`${status === 'suspended' ? 'Suspend' : 'Re-activate'} ${u.name}?`)) run(() => api.post(`/admin/users/${u.id}/status`, { status }), 'Updated.').then((r) => r && q.reload());
  };
  return (
    <>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(search); }}>
        <input className="input max-w-sm" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn-secondary">Search</button>
      </form>
      <Loadable q={q}>{(rows) => (
        <Table rows={rows} cols={[
          ['Name', (u) => (u.role === 'admin' ? u.name : <Link to={`/users/${u.id}`} className="link">{u.name}</Link>)], ['Email', (u) => u.email],
          ['Role', (u) => <span className="capitalize">{u.role}</span>], ['Wallet', (u) => money(u.balance_cents)], ['Joined', (u) => date(u.created_at)],
          ['Status', (u) => <Badge status={u.status} />],
          ['', (u) => u.role !== 'admin' && <button className={u.status === 'active' ? 'btn-danger btn-sm' : 'btn-secondary btn-sm'} disabled={busy} onClick={() => toggle(u)}>{u.status === 'active' ? 'Suspend' : 'Activate'}</button>],
        ]} />
      )}</Loadable>
    </>
  );
}

function Jobs() {
  const q = useApi('/admin/jobs');
  const [run, busy] = useAction();
  const remove = (j) => {
    const reason = window.prompt(`Remove "${j.title}"? Reason (shown to the client):`);
    if (reason !== null) run(() => api.post(`/admin/jobs/${j.id}/remove`, { reason }), 'Job removed.').then((r) => r && q.reload());
  };
  return (
    <Loadable q={q}>{(rows) => (
      <Table rows={rows} cols={[
        ['Job', (j) => <Link to={`/jobs/${j.id}`} className="link">{j.title}</Link>], ['Client', (j) => j.client_name], ['Category', (j) => j.category],
        ['Posted', (j) => date(j.created_at)], ['Status', (j) => <Badge status={j.status} />],
        ['', (j) => j.status !== 'removed' && <button className="btn-danger btn-sm" disabled={busy} onClick={() => remove(j)}>Remove</button>],
      ]} />
    )}</Loadable>
  );
}

function Revenue() {
  const q = useApi('/admin/revenue');
  return (
    <Loadable q={q}>{(rows) => (
      <Table rows={rows} empty="No fees earned yet." cols={[['Date', (t) => date(t.created_at)], ['Description', (t) => t.description], ['Amount', (t) => <b className="text-brand-700">{money(t.amount_cents)}</b>]]} />
    )}</Loadable>
  );
}
