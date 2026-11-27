import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ArrowLeft } from 'lucide-react';
import { api, ago, toDate } from '../api.js';
import { Link } from '../router.jsx';
import { useApp, useApi, Avatar, Spinner, Empty } from '../ui.jsx';

export default function Messages({ params }) {
  const convs = useApi('/conversations');
  const activeId = params.id ? Number(params.id) : null;

  // Refresh the list now and then so new chats and unread counts show up.
  useEffect(() => {
    const t = setInterval(() => convs.reload(), 15000);
    return () => clearInterval(t);
  }, [convs.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = convs.data || [];
  const active = list.find((c) => c.id === activeId);

  return (
    <div className="card grid h-[calc(100vh-10rem)] min-h-[480px] overflow-hidden md:grid-cols-[300px_1fr]">
      <aside className={`${activeId ? 'hidden md:flex' : 'flex'} flex-col border-r border-slate-200`}>
        <p className="border-b border-slate-200 px-4 py-4 font-bold">Messages</p>
        <div className="flex-1 overflow-y-auto">
          {!convs.data ? <Spinner /> : list.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No conversations yet.</p> : list.map((c) => (
            <Link key={c.id} to={`/messages/${c.id}`} className={`flex gap-3 border-b border-slate-100 px-4 py-3 hover:bg-slate-50 ${c.id === activeId ? 'bg-brand-50' : ''}`}>
              <Avatar user={c} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={`truncate text-sm ${c.unread ? 'font-bold' : 'font-semibold'}`}>{c.other_name}</p>
                  {c.unread > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}
                </div>
                {c.job_title && <p className="truncate text-xs text-brand-700">{c.job_title}</p>}
                <p className="truncate text-xs text-slate-500">{c.last_body || 'No messages yet'}</p>
              </div>
            </Link>
          ))}
        </div>
      </aside>
      <section className={`${activeId ? 'flex' : 'hidden md:flex'} min-h-0 flex-col`}>
        {activeId ? (
          convs.data && !active ? <p className="p-6 text-sm text-slate-500">Conversation not found.</p>
            : <Thread key={activeId} id={activeId} conv={active} onSent={convs.reload} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6"><Empty icon={MessageSquare} title="Select a conversation">Messages with clients and freelancers appear here.</Empty></div>
        )}
      </section>
    </div>
  );
}

function Thread({ id, conv, onSent }) {
  const { me, toast, refreshMe } = useApp();
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const bottom = useRef(null);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const rows = await api.get(`/conversations/${id}/messages?after=${lastId.current}`);
        if (stop) return;
        if (rows.length) {
          lastId.current = rows[rows.length - 1].id;
          setMsgs((m) => [...(m || []), ...rows.filter((r) => !(m || []).some((x) => x.id === r.id))]);
          refreshMe();
        } else setMsgs((m) => m || []);
      } catch (e) { if (!stop) setMsgs((m) => m || []); }
    };
    load();
    const t = setInterval(load, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [id, refreshMe]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const m = await api.post(`/conversations/${id}/messages`, { body: text });
      lastId.current = Math.max(lastId.current, m.id);
      setMsgs((list) => [...(list || []), m]);
      setText('');
      onSent();
    } catch (err) { toast(err.message, 'error'); } finally { setSending(false); }
  };

  return (
    <>
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <Link to="/messages" className="md:hidden" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
        {conv && <Avatar user={conv} size={36} />}
        <div className="min-w-0">
          {conv && <Link to={`/users/${conv.other_id}`} className="font-semibold hover:text-brand-700">{conv.other_name}</Link>}
          {conv?.job_title && <Link to={`/jobs/${conv.job_id}`} className="block truncate text-xs text-brand-700">{conv.job_title}</Link>}
        </div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
        {!msgs ? <Spinner /> : msgs.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">Say hello 👋</p> : msgs.map((m) => {
          const mine = m.sender_id === me.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm shadow-sm ${mine ? 'rounded-br-sm bg-brand-600 text-white' : 'rounded-bl-sm bg-white text-slate-800'}`}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <p className={`mt-1 text-[10px] ${mine ? 'text-brand-100' : 'text-slate-400'}`} title={toDate(m.created_at).toLocaleString()}>{ago(m.created_at)}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 p-3">
        <textarea className="input max-h-32 min-h-[44px] flex-1 resize-none" rows={1} placeholder="Write a message…" value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e); } }} />
        <button className="btn-primary h-11 w-11 p-0" disabled={sending || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </>
  );
}
