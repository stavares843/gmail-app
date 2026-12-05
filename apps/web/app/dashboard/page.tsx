'use client';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import clsx from 'clsx';
import { API } from '../../lib/api';

type Category = { id: string; name: string; description: string; emailCount?: number };
type Account = { id: string; emailAddress: string; provider: string };
type User = { id: string; email: string; name?: string | null };

type Email = {
  id: string;
  subject?: string | null;
  fromAddress?: string | null;
  aiSummary?: string | null;
  receivedAt: string;
  unsubscribeUrls: string[];
  unsubscribeStatus?: 'pending' | 'success' | 'failed' | null;
  unsubscribedAt?: string | null;
};

type EmailDetail = Email & {
  toAddress?: string | null;
  htmlBody?: string | null;
  rawBody?: string | null;
  archived?: boolean;
};

const UNCATEGORIZED: Category = { id: 'uncategorized', name: 'Uncategorized', description: 'Emails AI could not place' };
// Thin wrappers so every call sends the session cookie
const http = {
  get: (path: string, opts: { params?: Record<string, string> } = {}) => axios.get(`${API}${path}`, { withCredentials: true, ...opts }),
  post: (path: string, body: unknown) => axios.post(`${API}${path}`, body, { withCredentials: true }),
};

// "Jane Doe <jane@example.com>" -> "Jane Doe"
function senderName(from?: string | null) {
  if (!from) return 'Unknown sender';
  const m = from.match(/^\s*"?([^"<]+?)"?\s*</);
  return m ? m[1] : from;
}

function shortDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const diffDays = (now.getTime() - d.getTime()) / 86400000;
  if (diffDays < 6) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Links in an email open in a new tab; scripts stay blocked by the iframe sandbox. */
function withLinksInNewTab(html: string) {
  return `<base target="_blank">${html}`;
}

function StatusPill({ status }: { status: Email['unsubscribeStatus'] }) {
  if (!status) return null;
  return (
    <span
      className={clsx(
        'ml-2 inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium',
        status === 'success' && 'bg-green-100 text-green-800',
        status === 'pending' && 'bg-amber-100 text-amber-800',
        status === 'failed' && 'bg-red-100 text-red-800'
      )}
    >
      {status === 'success' ? 'Unsubscribed' : status === 'pending' ? 'Unsubscribing…' : 'Unsubscribe failed'}
    </span>
  );
}

export default function Dashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState<string>('all');
  const [categories, setCategories] = useState<Category[]>([UNCATEGORIZED]);
  const [category, setCategory] = useState<Category>(UNCATEGORIZED);
  const [emails, setEmails] = useState<Email[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [busy, setBusy] = useState<'sync' | 'categorize' | 'unsubscribe' | 'delete' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [healthy, setHealthy] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const accountParam: Record<string, string> = accountId === 'all' ? {} : { accountId };

  const loadCategories = useCallback(async () => {
    const r = await http.get('/categories/with-counts', { params: accountParam });
    const cats: Category[] = (r.data.categories as Category[])
      .filter((c) => c.name?.trim())
      .sort((a, b) => (b.emailCount || 0) - (a.emailCount || 0));
    const list = [...cats, UNCATEGORIZED];
    setCategories(list);
    setCategory((prev) => list.find((c) => c.id === prev.id) || list[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  // Only the latest request may update the list, so a slow response for a category
  // you already left can't overwrite the one you're looking at
  const listRequest = useRef(0);
  const loadEmails = useCallback(async () => {
    const id = ++listRequest.current;
    setListLoading(true);
    try {
      const path = category.id === UNCATEGORIZED.id ? '/emails/uncategorized' : `/emails/by-category/${category.id}`;
      const r = await http.get(path, { params: accountParam });
      if (id !== listRequest.current) return;
      setEmails(r.data.emails);
      setSelected({});
    } finally {
      if (id === listRequest.current) setListLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category.id, accountId]);

  // Session and accounts
  useEffect(() => {
    (async () => {
      try {
        const me = await http.get('/auth/me');
        if (!me.data.user) return;
        setUser(me.data.user);
        const acc = await http.get('/auth/accounts');
        setAccounts(acc.data.accounts);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (user) loadCategories().catch(() => setNotice({ kind: 'error', text: 'Could not load categories.' }));
  }, [user, loadCategories]);

  useEffect(() => {
    if (user) loadEmails().catch(() => setNotice({ kind: 'error', text: 'Could not load emails.' }));
  }, [user, loadEmails]);

  // Reading pane
  useEffect(() => {
    if (!openId) return setDetail(null);
    let alive = true;
    http
      .get(`/emails/${openId}`)
      .then((r) => alive && setDetail(r.data.email))
      .catch(() => alive && setDetail(null));
    return () => {
      alive = false;
    };
  }, [openId]);

  // Backend health, so actions are disabled during an outage
  useEffect(() => {
    let alive = true;
    const check = () =>
      http
        .get('/health')
        .then((r) => alive && setHealthy(r.data?.ok === true))
        .catch(() => alive && setHealthy(false));
    check();
    const id = setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const ids = emails.map((e) => e.id);
  const selectedIds = ids.filter((id) => selected[id]);
  const allSelected = ids.length > 0 && selectedIds.length === ids.length;
  const unsubscribable = emails.filter((e) => selected[e.id] && e.unsubscribeUrls?.length > 0).map((e) => e.id);
  const total = categories.reduce((n, c) => n + (c.emailCount || 0), 0);

  async function run(kind: NonNullable<typeof busy>, fn: () => Promise<string>) {
    setBusy(kind);
    setNotice(null);
    try {
      setNotice({ kind: 'ok', text: await fn() });
    } catch (e: any) {
      const status = e.response?.status;
      setNotice({
        kind: 'error',
        text:
          status === 429
            ? 'Gmail or Gemini rate limit reached. Try again in a few minutes.'
            : status === 403
              ? 'Gmail access was refused. Reconnect the account.'
              : e.response?.data?.error || 'Something went wrong. Try again.',
      });
    } finally {
      setBusy(null);
    }
  }

  const sync = () =>
    run('sync', async () => {
      const r = await http.post('/tasks/ingest', { days: 30, max: 50 });
      await Promise.all([loadCategories(), loadEmails()]);
      const imported = (r.data.results || []).reduce((n: number, x: any) => n + (x.imported || 0), 0);
      return `Synced ${imported} email${imported === 1 ? '' : 's'}.`;
    });

  const categorize = () =>
    run('categorize', async () => {
      const r = await http.post('/tasks/recategorize', { limit: 500 });
      await Promise.all([loadCategories(), loadEmails()]);
      return `Sorted ${r.data.updated} email${r.data.updated === 1 ? '' : 's'}.`;
    });

  const unsubscribe = (emailIds: string[]) =>
    run('unsubscribe', async () => {
      const r = await http.post('/tasks/unsubscribe', { emailIds });
      await loadEmails();
      if (openId && emailIds.includes(openId)) {
        const d = await http.get(`/emails/${openId}`);
        setDetail(d.data.email);
      }
      const ok = (r.data.results || []).filter((x: any) => x.status === 'success').length;
      return `Unsubscribed from ${ok} of ${emailIds.length}.`;
    });

  const remove = (emailIds: string[]) =>
    run('delete', async () => {
      await http.post('/emails/bulk-delete', { emailIds });
      setEmails((es) => es.filter((e) => !emailIds.includes(e.id)));
      setSelected({});
      if (openId && emailIds.includes(openId)) setOpenId(null);
      await loadCategories();
      return `Deleted ${emailIds.length} email${emailIds.length === 1 ? '' : 's'}.`;
    });

  async function addCategory(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    await run('categorize', async () => {
      await http.post('/categories', { name: newName.trim(), description: newDescription.trim() });
      setNewName('');
      setNewDescription('');
      setAdding(false);
      await loadCategories();
      return `Added “${newName.trim()}”. Run Categorize to sort emails into it.`;
    });
  }

  if (loading) return <div className="grid min-h-screen place-items-center text-sm text-zinc-500">Loading…</div>;

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-2xl font-semibold">Gmail AI Sorter</h1>
          <p className="mt-2 text-zinc-600">Sign in to see your sorted inbox.</p>
          <a href={`${API}/auth/google`} className="mt-5 inline-block rounded-lg bg-zinc-900 px-5 py-2.5 font-medium text-white hover:bg-zinc-700">
            Sign in with Google
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      {busy && <div className="top-progress" style={{ width: '100%' }} />}

      {/* Rail: account, actions, categories */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-100/60 p-3 md:flex">
        <div className="pb-3">
          <div className="truncate px-1 text-sm font-semibold">{user.name || user.email}</div>
          <select
            className="select-chevron mt-2 w-full appearance-none rounded-lg border border-zinc-200 bg-white py-2 pl-3 pr-9 text-xs text-zinc-600"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            aria-label="Filter by account"
          >
            <option value="all">All accounts ({accounts.length})</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.emailAddress}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={sync}
          disabled={!!busy || !healthy}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          {busy === 'sync' ? 'Syncing…' : 'Sync inbox'}
        </button>
        <button
          onClick={categorize}
          disabled={!!busy || !healthy}
          className="mt-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy === 'categorize' ? 'Sorting…' : 'Categorize'}
        </button>

        <div className="mt-5 px-2 text-[11px] font-medium text-zinc-500">Categories · {total}</div>
        <nav className="mt-1 flex-1 space-y-0.5 overflow-y-auto">
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setCategory(c);
                setOpenId(null);
              }}
              title={c.description}
              className={clsx(
                'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm',
                category.id === c.id ? 'bg-zinc-200 font-semibold text-zinc-900' : 'text-zinc-700 hover:bg-zinc-200/60'
              )}
            >
              <span className="truncate">{c.name}</span>
              {c.emailCount ? <span className="text-xs font-normal text-zinc-500">{c.emailCount}</span> : null}
            </button>
          ))}
        </nav>

        {adding ? (
          <form onSubmit={addCategory} className="mt-2 space-y-1.5 rounded-lg bg-white p-2 shadow-sm">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name, e.g. Receipts"
              className="w-full rounded border border-zinc-200 px-2 py-1 text-sm"
            />
            <input
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="What goes here, e.g. orders and invoices"
              className="w-full rounded border border-zinc-200 px-2 py-1 text-sm"
            />
            <div className="flex gap-1.5">
              <button type="submit" className="flex-1 rounded bg-zinc-900 py-1 text-xs font-medium text-white">
                Add
              </button>
              <button type="button" onClick={() => setAdding(false)} className="flex-1 rounded border border-zinc-200 py-1 text-xs">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button onClick={() => setAdding(true)} className="mt-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-600 hover:bg-zinc-200/60">
            + New category
          </button>
        )}
        <div className="mt-2 flex justify-between px-2 text-xs text-zinc-500">
          <a href={`${API}/auth/google`} className="hover:text-zinc-800">
            Connect account
          </a>
          <a href={`${API}/auth/logout`} className="hover:text-zinc-800">
            Sign out
          </a>
        </div>
      </aside>

      {/* Phones: the rail is hidden, so its controls live in a compact bar */}
      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t border-zinc-200 bg-white p-2 md:hidden">
        <select
          className="select-chevron min-w-0 flex-1 appearance-none rounded-lg border border-zinc-200 bg-white py-2 pl-3 pr-9 text-sm"
          value={category.id}
          onChange={(e) => {
            setCategory(categories.find((c) => c.id === e.target.value) || UNCATEGORIZED);
            setOpenId(null);
          }}
          aria-label="Category"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.emailCount ? ` (${c.emailCount})` : ''}
            </option>
          ))}
        </select>
        <button onClick={sync} disabled={!!busy || !healthy} className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {busy === 'sync' ? 'Syncing…' : 'Sync'}
        </button>
        <button onClick={categorize} disabled={!!busy || !healthy} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium disabled:opacity-50">
          Sort
        </button>
        <a href={`${API}/auth/logout`} className="px-2 text-xs text-zinc-500">
          Sign out
        </a>
      </div>

      {/* Email list */}
      <section className="flex w-full flex-col border-r border-zinc-200 bg-white pb-14 md:pb-0 lg:w-[400px] lg:shrink-0">
        <header className="border-b border-zinc-200 px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-semibold">{category.name}</h1>
            <span className="text-xs text-zinc-500">{emails.length} emails</span>
          </div>
          {category.description && <p className="truncate text-xs text-zinc-500">{category.description}</p>}
          <div className={clsx('mt-2 flex items-center gap-2 text-xs', ids.length === 0 && 'hidden')}>
            <label className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-zinc-600">
              <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? {} : Object.fromEntries(ids.map((id) => [id, true])))} />
              Select all
            </label>
            {selectedIds.length > 0 && (
              <>
                {unsubscribable.length > 0 && (
                  <button
                    onClick={() => unsubscribe(unsubscribable)}
                    disabled={!!busy}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 font-medium text-amber-900 disabled:opacity-50"
                  >
                    Unsubscribe ({unsubscribable.length})
                  </button>
                )}
                <button
                  onClick={() => remove(selectedIds)}
                  disabled={!!busy}
                  className="rounded-md border border-zinc-200 px-2 py-1 font-medium text-red-700 disabled:opacity-50"
                >
                  Delete ({selectedIds.length})
                </button>
              </>
            )}
          </div>
        </header>

        {!healthy && <div className="bg-amber-50 px-4 py-2 text-xs text-amber-900">The service is unavailable right now. Sync and actions are paused.</div>}
        {notice && (
          <div className={clsx('flex justify-between px-4 py-2 text-xs', notice.kind === 'ok' ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800')}>
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        <ul className="flex-1 overflow-y-auto">
          {emails.map((e) => (
            <li
              key={e.id}
              className={clsx('flex gap-3 border-b border-zinc-100 px-4 py-3', openId === e.id ? 'bg-indigo-50/70' : 'hover:bg-zinc-50')}
            >
              <input type="checkbox" className="mt-1" checked={!!selected[e.id]} onChange={() => setSelected((s) => ({ ...s, [e.id]: !s[e.id] }))} aria-label="Select email" />
              {/* Wide screens open the reading pane; small screens go to the email page */}
              <button
                onClick={() => {
                  if (window.matchMedia?.('(min-width: 1024px)').matches) setOpenId(e.id);
                  else window.location.assign(`/emails/${e.id}`);
                }}
                className="min-w-0 flex-1 text-left"
              >
                <EmailRow email={e} />
              </button>
            </li>
          ))}
          {!listLoading && emails.length === 0 && (
            <li className="px-6 py-12 text-center text-sm text-zinc-500">
              Nothing here yet. Use <b>Sync inbox</b> to pull in your latest emails.
            </li>
          )}
        </ul>
      </section>

      {/* Reading pane */}
      <main className="hidden min-w-0 flex-1 flex-col bg-white lg:flex">
        {detail ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="border-b border-zinc-200 px-6 py-4">
              <h2 className="text-lg font-semibold">{detail.subject || '(no subject)'}</h2>
              <div className="mt-0.5 text-xs text-zinc-500">
                {detail.fromAddress} · {new Date(detail.receivedAt).toLocaleString()}
                {detail.archived && ' · archived in Gmail'}
                <StatusPill status={detail.unsubscribeStatus} />
              </div>
              <div className="mt-3 rounded-lg bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
                <div className="mb-0.5 text-[11px] font-semibold text-indigo-600">AI summary</div>
                {detail.aiSummary || 'No summary for this email.'}
              </div>
              <div className="mt-3 flex gap-2 text-sm">
                {detail.unsubscribeUrls?.length > 0 && detail.unsubscribeStatus !== 'success' && (
                  <button onClick={() => unsubscribe([detail.id])} disabled={!!busy} className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 disabled:opacity-50">
                    Unsubscribe
                  </button>
                )}
                <button onClick={() => remove([detail.id])} disabled={!!busy} className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium text-red-700 hover:bg-zinc-50 disabled:opacity-50">
                  Delete
                </button>
                <Link href={`/emails/${detail.id}`} className="rounded-lg px-3 py-1.5 text-zinc-600 hover:bg-zinc-50">
                  Open full page
                </Link>
              </div>
            </div>
            {detail.htmlBody ? (
              // Sender's HTML: sandboxed, no scripts, no access to this page or session
              <iframe
                title="Email content"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={withLinksInNewTab(detail.htmlBody)}
                referrerPolicy="no-referrer"
                className="min-h-0 w-full flex-1 bg-white"
              />
            ) : (
              <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-6 py-4 font-sans text-sm text-zinc-700">{detail.rawBody}</pre>
            )}
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-sm text-zinc-400">Select an email to read its summary.</div>
        )}
      </main>
    </div>
  );
}

function EmailRow({ email }: { email: Email }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-semibold">
          {senderName(email.fromAddress)}
          <StatusPill status={email.unsubscribeStatus} />
        </span>
        <span className="shrink-0 text-xs text-zinc-400">{shortDate(email.receivedAt)}</span>
      </div>
      <div className="truncate text-sm text-zinc-800">{email.subject || '(no subject)'}</div>
      <div className="clamp-2 text-xs text-zinc-500">{email.aiSummary || 'No summary'}</div>
    </>
  );
}
