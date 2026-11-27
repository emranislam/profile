import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet as WalletIcon, Lock, Plus } from 'lucide-react';
import { api, money, date } from '../api.js';
import { query } from '../router.jsx';
import { useApp, useApi, useAction, Loadable, PageTitle, Badge, Modal, Field, Tabs } from '../ui.jsx';

const TYPE_LABEL = {
  deposit: 'Deposit', escrow_fund: 'Escrow funded', earning: 'Payment received', refund: 'Refund',
  withdrawal: 'Withdrawal', withdrawal_reversal: 'Withdrawal returned',
};

export default function WalletPage({ search }) {
  const { me, meta } = useApp();
  const q = useApi('/wallet');
  const [modal, setModal] = useState(null);
  const [tab, setTab] = useState('tx');
  const params = query(search);

  return (
    <div>
      <PageTitle action={
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => setModal('deposit')}><Plus className="h-4 w-4" />Add funds</button>
          <button className="btn-secondary" onClick={() => setModal('withdraw')}>Withdraw</button>
        </div>
      }>Wallet</PageTitle>
      {params.paid && <p className="mb-4 rounded-xl bg-brand-50 p-3 text-sm text-brand-800">Thank you! Your card payment is being confirmed and will appear in a moment.</p>}
      <Loadable q={q}>
        {(w) => (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card bg-gradient-to-br from-brand-700 to-brand-600 p-6 text-white">
                <p className="flex items-center gap-2 text-sm text-brand-100"><WalletIcon className="h-4 w-4" />Available balance</p>
                <p className="mt-2 text-3xl font-extrabold">{money(w.balance_cents)}</p>
              </div>
              <div className="card p-6">
                <p className="flex items-center gap-2 text-sm text-slate-500"><Lock className="h-4 w-4" />{me.role === 'client' ? 'You hold in escrow' : 'Held in escrow for you'}</p>
                <p className="mt-2 text-2xl font-bold">{money(me.role === 'client' ? w.escrow_as_client_cents : w.escrow_for_me_cents)}</p>
              </div>
              <div className="card p-6">
                <p className="text-sm text-slate-500">Withdrawals in progress</p>
                <p className="mt-2 text-2xl font-bold">{money(w.pending_withdrawals_cents)}</p>
              </div>
            </div>

            <div className="card mt-6 p-6">
              <Tabs value={tab} onChange={setTab} tabs={[['tx', 'Transactions'], ['dep', 'Deposits'], ['wd', 'Withdrawals']]} />
              {tab === 'tx' && (w.transactions.length === 0 ? <p className="text-sm text-slate-500">No transactions yet.</p> : (
                <div className="divide-y divide-slate-100">
                  {w.transactions.map((t) => (
                    <div key={t.id} className="flex items-center gap-3 py-3">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${t.amount_cents > 0 ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'}`}>
                        {t.amount_cents > 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{TYPE_LABEL[t.type] || t.type}</p>
                        <p className="truncate text-xs text-slate-500">{t.description} · {date(t.created_at)}</p>
                      </div>
                      <span className={`font-semibold ${t.amount_cents > 0 ? 'text-brand-700' : ''}`}>{t.amount_cents > 0 ? '+' : '−'}{money(Math.abs(t.amount_cents))}</span>
                    </div>
                  ))}
                </div>
              ))}
              {tab === 'dep' && <Table rows={w.payments} cols={[['Date', (p) => date(p.created_at)], ['Method', (p) => p.provider], ['Reference', (p) => p.external_id || '—'], ['Amount', (p) => money(p.amount_cents)], ['Status', (p) => <Badge status={p.status} />], ['Note', (p) => p.admin_note]]} />}
              {tab === 'wd' && <Table rows={w.withdrawals} cols={[['Date', (x) => date(x.created_at)], ['Method', (x) => x.method], ['Account', (x) => x.account_details], ['Amount', (x) => money(x.amount_cents)], ['Status', (x) => <Badge status={x.status} />], ['Note', (x) => x.admin_note]]} />}
            </div>
          </>
        )}
      </Loadable>
      {modal === 'deposit' && <DepositModal meta={meta} onClose={() => setModal(null)} onDone={() => { setModal(null); q.reload(); }} />}
      {modal === 'withdraw' && <WithdrawModal meta={meta} balance={q.data?.balance_cents || 0} onClose={() => setModal(null)} onDone={() => { setModal(null); q.reload(); }} />}
    </div>
  );
}

function Table({ rows, cols }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing here yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr className="text-xs uppercase text-slate-500">{cols.map(([h]) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r.id}>{cols.map(([h, f]) => <td key={h} className="px-2 py-2.5">{f(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function DepositModal({ meta, onClose, onDone }) {
  const { refreshMe, toast } = useApp();
  const [run, busy] = useAction();
  const methods = [
    ...(meta.payments.stripe ? [['stripe', 'Card (Visa / Mastercard)']] : []),
    ...meta.payments.manual.map((a) => [a.method, `${a.method} (send money)`]),
    ...(meta.payments.demo ? [['demo', 'Demo money (testing only)']] : []),
  ];
  const [form, setForm] = useState({ amount: '', provider: methods[0]?.[0] || '', reference: '', sender: '' });
  const manual = meta.payments.manual.find((a) => a.method === form.provider);

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api.post('/wallet/deposit', form);
      if (r.status === 'redirect') { window.location.href = r.url; return; }
      toast(r.status === 'pending' ? 'Thanks! We will check your payment and add it to your wallet soon.' : 'Funds added to your wallet.');
      refreshMe();
      onDone();
    });
  };

  if (!methods.length) return <Modal title="Add funds" onClose={onClose}><p className="text-sm text-slate-600">No payment method is set up yet. Please contact support.</p></Modal>;
  return (
    <Modal title="Add funds" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Amount (USD)"><input className="input" type="number" min="1" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
        <div>
          <p className="label">Payment method</p>
          <div className="space-y-2">
            {methods.map(([v, l]) => (
              <label key={v} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 text-sm ${form.provider === v ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                <input type="radio" className="accent-brand-600" checked={form.provider === v} onChange={() => setForm({ ...form, provider: v })} />{l}
              </label>
            ))}
          </div>
        </div>
        {manual && (
          <div className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm">
            <p>Send the amount (in local currency at today's rate) to <b>{manual.method}: {manual.account}</b>, then enter the details below. Your wallet is credited after we confirm the payment.</p>
            <Field label="Transaction ID"><input className="input" required value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
            <Field label="Your number / account"><input className="input" required value={form.sender} onChange={(e) => setForm({ ...form, sender: e.target.value })} /></Field>
          </div>
        )}
        {form.provider === 'demo' && <p className="rounded-xl bg-slate-100 p-3 text-xs text-slate-600">Demo mode: money is added instantly with no real payment. Turn this off before going live (DEMO_PAYMENTS=false).</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{form.provider === 'stripe' ? 'Continue to payment' : 'Add funds'}</button></div>
      </form>
    </Modal>
  );
}

function WithdrawModal({ meta, balance, onClose, onDone }) {
  const { refreshMe } = useApp();
  const [run, busy] = useAction();
  const [form, setForm] = useState({ amount: '', method: 'bKash', account_details: '' });
  return (
    <Modal title="Withdraw money" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => api.post('/wallet/withdraw', form), 'Withdrawal requested. We will send it soon.').then((r) => { if (r) { refreshMe(); onDone(); } }); }}>
        <p className="text-sm text-slate-600">Available: <b>{money(balance)}</b> · Minimum {money(meta.minWithdrawalCents)}</p>
        <Field label="Amount (USD)"><input className="input" type="number" min={meta.minWithdrawalCents / 100} max={balance / 100} step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
        <Field label="Send to">
          <select className="input" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            {['bKash', 'Nagad', 'Bank transfer', 'PayPal', 'Payoneer'].map((m) => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Account details" hint={form.method === 'Bank transfer' ? 'Account name, number, bank, branch and routing number.' : form.method === 'PayPal' || form.method === 'Payoneer' ? 'Your account email.' : 'Your personal account number.'}>
          <textarea className="input" required value={form.account_details} onChange={(e) => setForm({ ...form, account_details: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>Request withdrawal</button></div>
      </form>
    </Modal>
  );
}
