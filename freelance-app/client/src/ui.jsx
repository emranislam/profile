import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Star, X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from './api.js';

// ---------- app-wide state: current user, site settings, toasts ----------
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

// Load data from the API. Returns { data, error, loading, reload, setData }.
export function useApi(url, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(url) });
  const load = useCallback(() => {
    if (!url) return Promise.resolve();
    setState((s) => ({ ...s, loading: true, error: null }));
    return api.get(url).then(
      (data) => setState({ data, error: null, loading: false }),
      (error) => setState({ data: null, error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

// Run an API action with a busy flag and error/success toasts.
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async (fn, success) => {
    setBusy(true);
    try {
      const out = await fn();
      if (success) toast(success);
      return out;
    } catch (e) {
      toast(e.message, 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return [run, busy];
}

export function Toasts({ items, onClose }) {
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${t.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-brand-200 bg-white text-slate-800'}`}>
          {t.kind === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />}
          <span className="flex-1">{t.message}</span>
          <button onClick={() => onClose(t.id)} aria-label="Dismiss"><X className="h-4 w-4 opacity-60" /></button>
        </div>
      ))}
    </div>
  );
}

export function Spinner({ className = '' }) {
  return <div className={`flex justify-center py-16 ${className}`}><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
}

export function Loadable({ q, children }) {
  if (q.loading && !q.data) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  return children(q.data);
}

export function ErrorBox({ error }) {
  return (
    <div className="card mx-auto my-10 max-w-lg p-8 text-center">
      <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />
      <p className="font-medium">{error.status === 401 ? 'Please log in to see this page.' : error.message}</p>
    </div>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="card px-6 py-14 text-center">
      {Icon && <Icon className="mx-auto mb-3 h-10 w-10 text-slate-300" />}
      <p className="font-semibold text-slate-700">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function Avatar({ user, size = 40 }) {
  const name = user?.name || user?.other_name || '?';
  const url = user?.avatar_url || user?.other_avatar;
  const initials = name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
  if (url) return <img src={url} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `hsl(${hue} 45% 42%)` }} aria-hidden>
      {initials}
    </div>
  );
}

export function Stars({ value, size = 14, showValue = true, count }) {
  if (value == null) return <span className="text-xs text-slate-500">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="inline-flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} style={{ width: size, height: size }} className={i <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
        ))}
      </span>
      {showValue && <span className="font-semibold">{Number(value).toFixed(1)}</span>}
      {count != null && <span className="text-slate-500">({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <button type="button" key={i} onClick={() => onChange(i)} aria-label={`${i} stars`}>
          <Star className={`h-7 w-7 ${i <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
        </button>
      ))}
    </div>
  );
}

const BADGE = {
  open: 'bg-brand-50 text-brand-700', active: 'bg-brand-50 text-brand-700', funded: 'bg-blue-50 text-blue-700',
  submitted: 'bg-amber-50 text-amber-700', shortlisted: 'bg-blue-50 text-blue-700', hired: 'bg-brand-50 text-brand-700',
  released: 'bg-brand-50 text-brand-700', completed: 'bg-slate-100 text-slate-700', paid: 'bg-brand-50 text-brand-700',
  pending: 'bg-slate-100 text-slate-600', in_progress: 'bg-blue-50 text-blue-700', closed: 'bg-slate-100 text-slate-600',
  declined: 'bg-red-50 text-red-700', rejected: 'bg-red-50 text-red-700', failed: 'bg-red-50 text-red-700',
  disputed: 'bg-red-50 text-red-700', suspended: 'bg-red-50 text-red-700', removed: 'bg-red-50 text-red-700',
  refunded: 'bg-purple-50 text-purple-700', cancelled: 'bg-slate-100 text-slate-500', withdrawn: 'bg-slate-100 text-slate-500',
  resolved: 'bg-slate-100 text-slate-700',
};
export function Badge({ status, children }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${BADGE[status] || 'bg-slate-100 text-slate-700'}`}>
      {children || String(status).replace('_', ' ')}
    </span>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1 hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Pager({ page, pages, onPage }) {
  if (!pages || pages <= 1) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-3">
      <button className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Previous</button>
      <span className="text-sm text-slate-600">Page {page} of {pages}</span>
      <button className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
    </div>
  );
}

export function Skills({ list, max }) {
  const items = max ? list.slice(0, max) : list;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s) => <span key={s} className="chip">{s}</span>)}
      {max && list.length > max && <span className="chip">+{list.length - max}</span>}
    </div>
  );
}

export function PageTitle({ children, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{children}</h1>
      {action}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map(([key, label]) => (
        <button key={key} onClick={() => onChange(key)}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${value === key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

// Multi-line text that keeps line breaks.
export const Prose = ({ children, className = '' }) => <div className={`whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-700 ${className}`}>{children}</div>;
