'use client';

import { createClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';

const STATUS = { reading: 'Reading', ready: 'Ready', saving: 'Saving', saved: 'Saved', imported: 'Already imported', error: 'Error' };
const lines = (s) => s.split('\n').map((v) => v.trim()).filter(Boolean);

async function send(supabase, method, file, meta) {
  // token diambil ulang tiap request; getSession me-refresh bila kedaluwarsa
  const { data: auth } = await supabase.auth.getSession();
  const token = auth.session?.access_token;
  if (!token) throw new Error('Signed out. Sign in again.');
  const body = new FormData();
  body.append('image', file);
  if (meta) body.append('meta', JSON.stringify(meta));
  const res = await fetch('/api/admin/import', { method, body, headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export default function ImportClient({ platforms, scamTypes }) {
  const client = useRef(null);
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Dibuat saat dipakai saja: CI build memakai env placeholder
  const supabase = () =>
    (client.current ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY));

  useEffect(() => {
    try {
      const { data } = supabase().auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
      return () => data.subscription.unsubscribe();
    } catch {
      setError('Sign-in is not configured on this server.');
    }
  }, []);

  const signIn = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { error: failed } = await supabase().auth.signInWithPassword({
        email: form.get('email'),
        password: form.get('password'),
      });
      if (failed) setError(failed.message);
    } catch {
      setError('Sign-in failed.');
    }
    setBusy(false);
  };

  if (!user) {
    return (
      <div className="w sec" style={{ maxWidth: 440 }}>
        {/* method="post": submit sebelum hydration tidak boleh menaruh password di URL / log Nginx */}
        <form className="card fld" method="post" onSubmit={signIn}>
          <h1 className="h2">Admin sign in</h1>
          <div>
            <label className="lbl" htmlFor="email">
              Email
            </label>
            <input className="in" id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div>
            <label className="lbl" htmlFor="password">
              Password
            </label>
            <input className="in" id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className="btn" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    );
  }

  // Hanya tampilan; server tetap memeriksa role di setiap request
  if (user.app_metadata?.role !== 'admin') {
    return (
      <div className="w sec" style={{ maxWidth: 440 }}>
        <div className="card fld">
          <p className="err" role="alert">
            This account is not an admin
          </p>
          <button type="button" className="btn" onClick={() => supabase().auth.signOut()}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <Importer supabase={supabase()} email={user.email} platforms={platforms} scamTypes={scamTypes} />;
}

function Importer({ supabase, email, platforms, scamTypes }) {
  const [rows, setRows] = useState([]);
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const input = useRef(null);
  const queue = useRef(Promise.resolve());
  const busy = useRef(false);
  const nextId = useRef(0);

  const patch = (id, change) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)));

  const read = async ({ id, file }) => {
    try {
      const data = await send(supabase, 'POST', file);
      if (data.imported) return patch(id, { status: 'imported' });
      patch(id, {
        status: 'ready',
        warning: data.warning,
        platform: data.platform,
        text: data.text,
        phones: data.phones.join('\n'),
        accounts: data.accounts.join('\n'),
      });
    } catch (err) {
      patch(id, { status: 'error', error: err.message });
    }
  };

  const retry = (row) => {
    patch(row.id, { status: 'reading', error: '' });
    queue.current = queue.current.then(() => read(row));
  };

  const add = (files) => {
    const added = [...files].map((file) => ({
      id: nextId.current++,
      file,
      url: URL.createObjectURL(file), // ponytail: dilepas saat tab ditutup
      status: 'reading',
      platform: '',
      text: '',
      phones: '',
      accounts: '',
      company: '',
      scamType: '',
      label: '',
    }));
    setRows((all) => [...all, ...added]);
    // satu per satu, OCR berat
    for (const row of added) queue.current = queue.current.then(() => read(row));
  };

  const approved = rows.filter((r) => r.status === 'ready' && (r.label === 'scam' || r.label === 'legit'));

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const batch = approved;
    for (const r of batch) patch(r.id, { status: 'saving', error: '' });
    for (const r of batch) {
      try {
        const data = await send(supabase, 'PUT', r.file, {
          label: r.label,
          platform: r.platform,
          text: r.text,
          phones: lines(r.phones),
          accounts: lines(r.accounts),
          company: r.company,
          scamType: r.scamType,
        });
        patch(r.id, { status: data.imported ? 'imported' : 'saved' });
      } catch (err) {
        patch(r.id, { status: 'ready', error: err.message });
      }
    }
    busy.current = false;
    setSaving(false);
  };

  return (
    <div
      className="w sec"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add(e.dataTransfer.files);
      }}
    >
      <h1 className="ttl">Import screenshots</h1>
      <p className="mb sm mu">
        {email}{' '}
        <button type="button" className="chip" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </p>
      <div className={`drop mb ${over ? 'over' : ''}`} onClick={() => input.current?.click()}>
        <b>Drop screenshots here, or click to choose</b>
        <span className="mu sm">PNG, JPEG or WebP, up to 5 MB each. OCR runs on this server.</span>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <div className="lst">
        {rows.map((r) => {
          const field = (key) => ({
            id: `${key}-${r.id}`,
            className: 'in',
            value: r[key],
            onChange: (e) => patch(r.id, { [key]: e.target.value }),
          });
          const label = (key, text) => (
            <label className="lbl sm" htmlFor={`${key}-${r.id}`}>
              {text}
            </label>
          );
          return (
            <div key={r.id} className="card">
              <p className="mb">
                <b>{r.file.name}</b> <span className={`tag ${r.status === 'error' ? 'r' : ''}`}>{STATUS[r.status]}</span>
              </p>
              <div className="split" style={{ gridTemplateColumns: '260px minmax(0,1fr)' }}>
                <a href={r.url} target="_blank" rel="noreferrer">
                  <img src={r.url} alt={r.file.name} className="prev" style={{ maxHeight: 420 }} />
                </a>
                <fieldset className="fld" disabled={r.status !== 'ready'} style={{ border: 0, padding: 0, margin: 0 }}>
                  <div>
                    {label('text', 'Message text')}
                    <textarea {...field('text')} rows={6} maxLength={10000} />
                  </div>
                  <div className="split s11">
                    <div>
                      {label('phones', 'Phone numbers (one per line)')}
                      <textarea {...field('phones')} rows={3} />
                    </div>
                    <div>
                      {label('accounts', 'Accounts (one per line)')}
                      <textarea {...field('accounts')} rows={3} />
                    </div>
                  </div>
                  <div className="split s11">
                    <div>
                      {label('platform', 'Platform')}
                      <select {...field('platform')}>
                        <option value="">Not set</option>
                        {platforms.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      {label('company', 'Company')}
                      <input {...field('company')} maxLength={200} />
                    </div>
                  </div>
                  <div>
                    {label('scamType', 'Scam type')}
                    <select {...field('scamType')}>
                      <option value="">Not set</option>
                      {scamTypes.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="chips">
                    {['scam', 'legit', 'skip'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`chip ${r.label === v ? 'on' : ''}`}
                        aria-pressed={r.label === v}
                        onClick={() => patch(r.id, { label: r.label === v ? '' : v })}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
              {r.status === 'error' && (
                <button type="button" className="btn k" onClick={() => retry(r)}>
                  Retry
                </button>
              )}
              {r.warning && <p className="err">{r.warning}</p>}
              {r.error && (
                <p className="err" role="alert">
                  {r.error}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {rows.length > 0 && (
        <button type="button" className="btn l full" disabled={saving || !approved.length} onClick={save}>
          {saving ? 'Saving…' : `Save approved (${approved.length})`}
        </button>
      )}
    </div>
  );
}
