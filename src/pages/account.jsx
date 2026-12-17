// Register, login and the customer dashboard.
import { useState } from 'react';
import { api, useApp, useLoad, useForm, useAction, Link, Field, Err, Spinner, PageHero, Status, rs, when } from '../ui.jsx';
import { OrderCard } from './shop.jsx';

function SignIn() {
  const { reload } = useApp();
  const [mode, setMode] = useState('login'), [f, bind] = useForm();
  const { busy, error, act } = useAction();
  return <><PageHero title={mode === 'login' ? 'Sign in' : 'Create account'} />
    <section className="section wrap slim"><form className="card formgrid one" onSubmit={act(async () => { await api('/api/auth/' + mode, f); await reload(); })}>
      {mode === 'register' && <Field label="Full Name" required {...bind('name')} />}
      <Field label="Mobile Number" type="tel" autoComplete="username" required {...bind('phone')} />
      {mode === 'register' && <Field label="Email (Optional)" type="email" {...bind('email')} />}
      <Field label="Password" type="password" minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required {...bind('password')} />
      <Err>{error}</Err><button className="btn full" disabled={busy}>{mode === 'login' ? 'Sign in' : 'Register'}</button>
      <button type="button" className="linkbtn" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}</button>
      {mode === 'login' && <p className="note">Forgot your password? Contact the shop to reset it.</p>}
    </form><p className="center">No account needed to <Link to="/track">track a repair</Link>.</p></section></>;
}

function Dashboard() {
  const { data, reload } = useLoad('/api/account');
  const app = useApp();
  const [tab, setTab] = useState('Repairs');
  const [p, bindP] = useForm({ name: app.site.user.name, whatsapp: app.site.user.whatsapp, email: app.site.user.email });
  const [a, bindA, setA] = useForm();
  const { busy, error, act } = useAction();
  if (!data) return <Spinner />;
  return <><PageHero title={'Hello, ' + data.profile.name}>{data.profile.phone}</PageHero>
    <section className="section wrap narrow">
      <div className="chips">{['Repairs', 'Orders', 'Payments', 'Updates', 'Addresses', 'Profile'].map(t => <button key={t} className={'catchip' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>{t}</button>)}
        <button className="catchip" onClick={async () => { await api('/api/auth/logout', {}); await app.reload(); }}>Sign out</button></div>
      {tab === 'Repairs' && (data.bookings.length ? data.bookings.map(b => <div className="card" key={b.code}><div className="row between"><h3>{b.code}</h3><Status v={b.status} /></div>
        <p>{b.brand} {b.model} · {b.category}</p><p className="muted">{when(b.created_at)}{b.payable != null && ` · Total ${rs(b.payable)}`}</p><Link className="btn sm" to={'/track?id=' + b.code}>Track status</Link></div>) : <p className="empty">No repair bookings yet. <Link to="/repair">Book a repair</Link></p>)}
      {tab === 'Orders' && (data.orders.length ? data.orders.map(o => <OrderCard key={o.code} o={o} />) : <p className="empty">No orders yet.</p>)}
      {tab === 'Payments' && (data.payments.length || data.orders.length ? <div className="card scroll"><table><thead><tr><th>Order</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>
        {data.orders.map(o => <tr key={o.code}><td>{o.code}</td><td>{rs(o.total)}</td><td>{o.method.toUpperCase()}{data.payments.find(x => x.code === o.code && x.gateway_payment_id) && <small> · {data.payments.find(x => x.code === o.code && x.gateway_payment_id).gateway_payment_id}</small>}</td><td><Status v={o.payment_status} /></td></tr>)}</tbody></table></div> : <p className="empty">No payments yet.</p>)}
      {tab === 'Updates' && (data.notifications.length ? data.notifications.map((n, i) => <div className="card" key={i}><b>{n.event}</b><p>{n.message}</p><small className="muted">{when(n.created_at)}</small></div>) : <p className="empty">No updates yet.</p>)}
      {tab === 'Addresses' && <>
        {data.addresses.map(x => <div className="card row between" key={x.id}><div><b>{x.label || 'Address'}</b><p>{x.address}, {x.area} {x.city} {x.state} {x.pincode}</p></div><button className="linkbtn" onClick={act(async () => { await api('/api/account/addresses/' + x.id, null, 'DELETE'); await reload(); })}>Delete</button></div>)}
        <form className="card formgrid" onSubmit={act(async () => { await api('/api/account/addresses', a); setA({}); await reload(); })}><h3 className="wide">Add an address</h3>
          <Field label="Label (Home, Office)" {...bindA('label')} /><Field label="Area / Locality" {...bindA('area')} /><Field label="Address" wide required {...bindA('address')} />
          <Field label="City" required {...bindA('city')} /><Field label="State" {...bindA('state')} /><Field label="Pincode" required maxLength="6" {...bindA('pincode')} />
          <div className="wide"><Err>{error}</Err><button className="btn" disabled={busy}>Save address</button></div></form>
      </>}
      {tab === 'Profile' && <form className="card formgrid" onSubmit={act(async () => { await api('/api/account/profile', p); await app.reload(); await reload(); app.say('Profile saved'); })}>
        <Field label="Full Name" required {...bindP('name')} /><Field label="WhatsApp Number" {...bindP('whatsapp')} /><Field label="Email" type="email" {...bindP('email')} />
        <h4 className="wide">Change password (optional)</h4><Field label="Current password" type="password" {...bindP('current')} /><Field label="New password" type="password" {...bindP('password')} />
        <div className="wide"><Err>{error}</Err><button className="btn" disabled={busy}>Save changes</button></div></form>}
    </section></>;
}

export const Account = () => useApp().site.user ? <Dashboard /> : <SignIn />;
