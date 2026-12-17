// Shared helpers and components: API, routing, app context, icons, form fields.
import { createContext, useContext, useEffect, useRef, useState } from 'react';

const UNAVAILABLE = 'This feature is not available right now. Please try again later.';
const fail = (message, status) => { throw Object.assign(new Error(message), { status }); };

export async function api(url, body, method) {
  let r;
  try {
    r = await fetch(url, { method: method || (body ? 'POST' : 'GET'), headers: body || method ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : method ? '{}' : undefined });
  } catch {
    fail('Could not connect. Please check your internet connection and try again.', 0);
  }
  // Static hosts answer missing API routes with an HTML page (404, or 200 for SPA fallbacks), so only trust JSON.
  const json = (r.headers.get('content-type') || '').includes('json');
  const data = json ? await r.json().catch(() => null) : null;
  if (!r.ok) fail(data?.error || (r.status === 404 ? UNAVAILABLE : 'Something went wrong. Please try again.'), r.status);
  if (data === null) fail(UNAVAILABLE, 404);
  return data;
}

/** Like api(), but resolves to `fallback` on any error so the page can keep rendering. */
export const apiOr = (url, fallback) => api(url).catch(e => { console.warn(`${url} unavailable (${e.status ?? 'error'}): using default data`); return fallback; });

/** Load data for a URL; reload() refetches. */
export function useLoad(url, every) {
  const [state, set] = useState({});
  const current = useRef(url);
  current.current = url;
  const reload = () => url && api(url).then(data => current.current === url && set({ data, url }), e => current.current === url && set({ error: e.message, url }));
  useEffect(() => {
    reload();
    if (!every) return;
    const t = setInterval(reload, every);
    return () => clearInterval(t);
  }, [url]);
  return { data: state.data, error: state.error, loading: state.url !== url, reload };
}

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export const go = to => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); };
export const Link = ({ to, onClick, ...p }) => <a href={to} {...p} onClick={e => { onClick?.(); if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go(to); }} />;

export const rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
export const when = s => s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
export const nice = s => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

const PATHS = {
  screen: 'M7 2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2zM11 19h2M9 6l3 4-2 2 3 3', battery: 'M3 8h15v8H3zM21 11v2M11 9l-3 3h4l-3 3',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4', speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M19 6a8 8 0 010 12',
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3', camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  drop: 'M12 3s7 7 7 12a7 7 0 01-14 0c0-5 7-12 7-12z', chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', signal: 'M4 20v-4M9 20v-8M14 20V8M19 20V4', wrench: 'M15 4a5 5 0 00-5 6.5L3 17.5 6.500 21l7-7A5 5 0 0020 9l-3 3-4-1-1-4z',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', truck: 'M3 6h11v10H3zM14 9h4l3 4v3h-7M7 16a2 2 0 100 4 2 2 0 000-4zM17 16a2 2 0 100 4 2 2 0 000-4z',
  home: 'M3 11l9-8 9 8M5 10v11h14V10M10 21v-6h4v6', cart: 'M3 4h2l2.500 11h11L21 7H6M9 19a1.500 1.500 0 100 .1M17 19a1.500 1.500 0 100 .1',
  heart: 'M12 20S3 15 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500C21 15 12 20 12 20z', user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21a8 8 0 0116 0',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', menu: 'M4 7h16M4 12h16M4 17h16', check: 'M5 12l5 5 9-10', tag: 'M3 3h8l10 10-8 8L3 11zM7.500 7.500h.1',
};
export const Icon = ({ name, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name] || PATHS.wrench} /></svg>;

export const Spinner = () => <div className="boot"><span className="spinner" /></div>;
export const Err = ({ children }) => children ? <p className="error" role="alert">{children}</p> : null;
export const Status = ({ v }) => <span className={'pill ' + String(v).toLowerCase().replace(/[^a-z]+/g, '-')}>{nice(v)}</span>;

export function Field({ label, as = 'input', options, wide, ...p }) {
  const T = as;
  return <label className={'field' + (wide ? ' wide' : '')}><span>{label}{p.required && ' *'}</span>
    {options ? <select {...p}><option value="">Select…</option>{options.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>)}</select> : <T {...p} />}
  </label>;
}

/** Controlled form state: const [f, bind] = useForm(); <Field {...bind('name')} /> */
export function useForm(initial = {}) {
  const [f, set] = useState(initial);
  const bind = name => ({ name, value: f[name] ?? '', onChange: e => { const v = e.target.value; set(x => ({ ...x, [name]: v })); } });
  return [f, bind, set];
}

/** Wrap an async action with busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const act = fn => async e => {
    e?.preventDefault?.();
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(e); } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return { busy, error, act, setError };
}

/** Downscale large photos in the browser before upload. */
export const readImage = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    resolve(c.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => reject(new Error('Could not read that image'));
  img.src = url;
});

export function Reveal({ children, className = '' }) {
  const ref = useRef(), [seen, set] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => e.isIntersecting && set(true), { threshold: 0.08 });
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${seen ? 'in' : ''} ${className}`}>{children}</div>;
}

export const Head = ({ eyebrow, title, children }) => <div className="head">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{children && <p>{children}</p>}</div>;
export const PageHero = ({ title, children }) => <header className="pagehero"><div className="wrap"><h1>{title}</h1>{children && <p>{children}</p>}</div></header>;
