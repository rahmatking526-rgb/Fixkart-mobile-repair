// Booking form, confirmation and live tracking.
import { useEffect, useState } from 'react';
import { api, useApp, useLoad, useForm, useAction, go, Link, Icon, Field, Err, Spinner, Head, PageHero, Status, readImage, rs, when } from '../ui.jsx';
import { Process } from './site.jsx';

export const DISCLAIMER = 'Displayed prices are estimates. Final repair charges will be confirmed after physical inspection of your device.';
const range = (a, b) => a == null ? null : `${rs(a)} - ${rs(b)}`;
const FLOW = ['Booking Confirmed', 'Pickup Scheduled', 'Device Picked Up', 'Received at Repair Center', 'Device Inspection', 'Estimate Generated', 'Customer Approval Pending', 'Repair in Progress', 'Repair Completed', 'Out for Delivery', 'Successfully Delivered'];

export function Repair() {
  const { site } = useApp();
  const options = useLoad('/api/repair/options').data;
  const u = site.user || {};
  const [f, bind, set] = useForm({ name: u.name, phone: u.phone, whatsapp: u.whatsapp, email: u.email, category: new URLSearchParams(location.search).get('category') || '' });
  const [images, setImages] = useState([]), [agree, setAgree] = useState(false);
  const { busy, error, act, setError } = useAction();
  const account = useLoad(site.user ? '/api/account' : null).data;
  const [quote, setQuote] = useState(), [refresh, setRefresh] = useState(0);
  const q = new URLSearchParams({ brand: f.brand || '', model: f.model || '', category: f.category || '', pincode: /^\d{6}$/.test(f.pincode) ? f.pincode : '' }).toString();
  useEffect(() => {
    setQuote(null);
    let live = true;
    const t = setTimeout(() => api('/api/repair/quote?' + q).then(x => live && setQuote(x), () => {}), 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, refresh]);
  if (!options) return <Spinner />;
  const models = options.brands.find(b => b.name.toLowerCase() === f.brand?.toLowerCase())?.models || [];
  const c = quote?.charges;

  const submit = act(async () => {
    if (!c) throw new Error('Please wait for the charges to load');
    try {
      const { code } = await api('/api/repair/bookings', { ...f, images, agree, quoted_total: c.total });
      go('/booking/' + code);
    } catch (e) { if (e.status === 409) setRefresh(n => n + 1); throw e; }
  });
  const addImages = async e => {
    try { const files = [...e.target.files].slice(0, 4 - images.length); const data = await Promise.all(files.map(readImage)); setImages(x => [...x, ...data].slice(0, 4)); }
    catch (x) { setError(x.message); }
    e.target.value = '';
  };

  return <>
    <PageHero title="Mobile Repair">Get Your Mobile Repaired Without Leaving Home!</PageHero>
    <section className="dark section"><div className="wrap"><Head eyebrow="Doorstep pickup & delivery" title="How it works" /><Process /><p className="center"><a className="btn" href="#book">BOOK YOUR REPAIR</a></p></div></section>
    <section className="section wrap" id="book">
      <Head eyebrow="Repair categories" title="What needs fixing?" />
      <div className="chips">{options.categories.map(k => <button type="button" key={k.name} className={'catchip' + (f.category === k.name ? ' on' : '')} onClick={() => set(x => ({ ...x, category: k.name }))}><Icon name={k.icon} size={18} /> {k.name}</button>)}</div>
      <form className="booking" onSubmit={submit}>
        <div>
          <fieldset className="card formgrid"><legend>Customer Information</legend>
            <Field label="Full Name" required autoComplete="name" {...bind('name')} />
            <Field label="Mobile Number" type="tel" required autoComplete="tel" {...bind('phone')} />
            <Field label="WhatsApp Number" type="tel" required {...bind('whatsapp')} />
            <Field label="Email (Optional)" type="email" autoComplete="email" {...bind('email')} />
          </fieldset>
          <fieldset className="card formgrid"><legend>Pickup Information</legend>
            {account?.addresses.length > 0 && <Field label="Use a saved address" wide options={account.addresses.map(a => [a.id, `${a.label || 'Address'}: ${a.address}, ${a.city} ${a.pincode}`])}
              value="" onChange={e => { const a = account.addresses.find(x => x.id === +e.target.value); if (a) set(x => ({ ...x, address: a.address, area: a.area || '', city: a.city, state: a.state || '', pincode: a.pincode })); }} />}
            <Field label="Complete Address" as="textarea" rows="2" wide required {...bind('address')} />
            <Field label="House / Street Details" required {...bind('house')} />
            <Field label="Area / Locality" required {...bind('area')} />
            <Field label="City" required {...bind('city')} />
            <Field label="State" required {...bind('state')} />
            <Field label="Pincode" inputMode="numeric" maxLength="6" required {...bind('pincode')} />
          </fieldset>
          <fieldset className="card formgrid"><legend>Device Information</legend>
            <Field label="Mobile Brand" required list="brands" {...bind('brand')} />
            <Field label="Mobile Model" required list="models" {...bind('model')} />
            <datalist id="brands">{options.brands.map(b => <option key={b.name} value={b.name} />)}</datalist>
            <datalist id="models">{models.map(m => <option key={m} value={m} />)}</datalist>
            <Field label="Device Color (Optional)" {...bind('color')} />
            <Field label="IMEI Number (Optional)" inputMode="numeric" maxLength="15" {...bind('imei')} />
          </fieldset>
          <fieldset className="card formgrid"><legend>Repair Information</legend>
            <Field label="Repair Category" required options={options.categories.map(k => k.name)} {...bind('category')} />
            <Field label="Describe Your Problem" as="textarea" rows="3" wide required {...bind('description')} />
            <label className="field wide"><span>Upload Problem Images (Optional, up to 4)</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addImages} /></label>
            <div className="thumbs wide">{images.map((src, i) => <button type="button" key={i} onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label="Remove image"><img src={src} alt={'Problem photo ' + (i + 1)} />×</button>)}</div>
          </fieldset>
          <fieldset className="card formgrid"><legend>Pickup Scheduling</legend>
            <Field label="Preferred Pickup Date" type="date" required min={options.today} {...bind('pickup_date')} />
            <Field label="Preferred Pickup Time Slot" required options={options.slots} {...bind('slot')} />
          </fieldset>
        </div>
        <aside className="card summary">
          <h3>Your estimate</h3>
          {quote?.price ? <p className="price">Estimated Price: <b>{range(quote.price.price_min, quote.price.price_max)}</b></p> : <p className="muted">{f.brand && f.model && f.category ? 'We will share the estimate after inspecting your device.' : 'Choose brand, model and repair category to see an estimate.'}</p>}
          <p className="note">{DISCLAIMER}</p>
          <hr />
          {!c ? <p className="muted">Calculating charges…</p> : !c.serviceable ? <Err>Sorry, we do not currently pick up from this pincode.</Err> : <>
            <p className="line"><span>Pickup charge</span><b>{c.pickup ? rs(c.pickup) : 'FREE'}</b></p>
            <p className="line"><span>Delivery charge</span><b>{c.delivery ? rs(c.delivery) : 'FREE'}</b></p>
            <p className="line total"><span>Pickup + delivery</span><b>{rs(c.total)}</b></p>
            {c.minBooking > 0 && <p className="note">Minimum repair amount: {rs(c.minBooking)}</p>}
            {c.freePickupAbove > 0 && <p className="note">Free pickup on repairs of {rs(c.freePickupAbove)} and above.</p>}
            {!/^\d{6}$/.test(f.pincode) && <p className="note">Enter your pincode to see charges for your area.</p>}
          </>}
          <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} required /> I agree to the doorstep pickup and home delivery service.</label>
          <Err>{error}</Err>
          <button className="btn full" disabled={busy || !c?.serviceable}>{busy ? 'Booking…' : 'Confirm booking'}</button>
        </aside>
      </form>
    </section>
  </>;
}

function Summary({ b }) {
  return <dl className="detail">
    <dt>Customer</dt><dd>{b.name}, {b.phone}</dd>
    <dt>Device</dt><dd>{b.brand} {b.model}{b.color && ` (${b.color})`}</dd>
    <dt>Repair</dt><dd>{b.category}<br /><span className="muted">{b.description}</span></dd>
    <dt>Pickup</dt><dd>{b.pickup_date}, {b.slot}<br />{b.house}, {b.address}, {b.area}, {b.city}, {b.state} {b.pincode}</dd>
    <dt>Online estimate</dt><dd>{range(b.est_min, b.est_max) || 'After inspection'}</dd>
    {b.billed != null && <><dt>Final repair amount</dt><dd><b>{rs(b.billed)}</b></dd></>}
    <dt>Pickup + delivery</dt><dd>{rs(b.pickup_fee + b.delivery_fee)}</dd>
    {b.payable != null && <><dt>Total payable</dt><dd className="price"><b>{rs(b.payable)}</b></dd></>}
    {b.executive && <><dt>Pickup executive</dt><dd>{b.executive}</dd></>}
    {b.completion_notes && <><dt>Completion notes</dt><dd>{b.completion_notes}</dd></>}
  </dl>;
}

export function Confirmation({ code }) {
  const { data: b, error } = useLoad('/api/repair/bookings/' + code);
  if (error) return <div className="wrap section center"><Err>{error}</Err><Link className="btn" to="/track">Track Repair</Link></div>;
  if (!b) return <Spinner />;
  return <section className="section wrap narrow center">
    <div className="tick"><Icon name="check" size={44} /></div>
    <h1>Booking Confirmed</h1><p>Save your Booking ID to track the repair.</p>
    <p className="code">{b.code}</p>
    <div className="card left"><Summary b={b} /><p className="note">{DISCLAIMER}</p></div>
    <div className="row center"><Link to={'/track?id=' + b.code} className="btn">Track this repair</Link><button className="btn ghost dk" onClick={() => print()}>Print</button></div>
  </section>;
}

export function Timeline({ b }) {
  const at = Object.fromEntries(b.history.map(h => [h.status, h.created_at]));
  if (b.status === 'Cancelled') return <p className="error">This booking was cancelled on {when(at.Cancelled)}.</p>;
  const current = FLOW.indexOf(b.status);
  return <ol className="timeline">{FLOW.map((s, i) => <li key={s} className={i < current || b.status === FLOW[10] ? 'done' : i === current ? 'now' : ''}>
    <i>{i < current || b.status === FLOW[10] ? '✓' : i + 1}</i><div><b>{s}</b><small>{i <= current ? at[s] ? when(at[s]) : '—' : ''}</small>
      {b.history.filter(h => h.status === s && h.note).map((h, j) => <small key={j}>{h.note} · {when(h.created_at)}</small>)}</div>
  </li>)}</ol>;
}

export function Track() {
  const [f, bind] = useForm({ code: new URLSearchParams(location.search).get('id') || '' });
  const [b, setB] = useState(), [creds, setCreds] = useState();
  const [review, bindReview] = useForm();
  const { busy, error, act } = useAction();
  const { say, reload } = useApp();
  useEffect(() => { // live updates while the page is open
    if (!creds) return;
    const t = setInterval(() => api('/api/repair/track', creds).then(setB, () => {}), 30000);
    return () => clearInterval(t);
  }, [creds]);
  const decide = approve => act(async () => setB(await api('/api/repair/decision', { ...creds, approve })));
  return <>
    <PageHero title="Track Repair">Enter your Booking ID and registered mobile number.</PageHero>
    <section className="section wrap narrow">
      <form className="card formgrid" onSubmit={act(async () => { setB(null); setB(await api('/api/repair/track', f)); setCreds({ ...f }); })}>
        <Field label="Repair Booking ID" placeholder="RPR-XXXXXXXX" required {...bind('code')} />
        <Field label="Registered Mobile Number" type="tel" required {...bind('phone')} />
        <div className="wide"><Err>{error}</Err><button className="btn" disabled={busy}>Track repair</button></div>
      </form>
      {b && <>
        <div className="card"><div className="row between"><h3>{b.code}</h3><Status v={b.status} /></div>
          {b.approval === 'pending' && <div className="approval"><h4>Your approval is needed</h4>
            <p>{b.billed != null ? `Final repair amount: ${rs(b.billed)}` : `Updated estimate: ${range(b.est_min, b.est_max)}`} + {rs(b.pickup_fee + b.delivery_fee)} pickup and delivery.</p>
            <div className="row"><button className="btn" disabled={busy} onClick={decide(true)}>Approve repair</button><button className="btn ghost dk" disabled={busy} onClick={decide(false)}>Decline</button></div></div>}
          {b.approval === 'approved' && <p className="ok">You approved the estimate.</p>}
          {b.approval === 'declined' && <p className="error">You declined the estimate. We will contact you about returning the device.</p>}
          <Summary b={b} />
          {b.estimates.length > 0 && <><h4>Estimate updates</h4><ul>{b.estimates.map((e, i) => <li key={i}>{when(e.created_at)}: {e.final_cost != null ? `final ${rs(e.final_cost)}` : range(e.est_min, e.est_max)}</li>)}</ul></>}
          <p className="note">{DISCLAIMER}</p>
        </div>
        <div className="card"><h3>Repair progress</h3><Timeline b={b} /></div>
        {b.status === FLOW[10] && !b.reviewed && <form className="card formgrid" onSubmit={act(async () => { await api('/api/repair/review', { ...creds, ...review }); setB({ ...b, reviewed: true }); say('Thank you for your review'); reload(); })}>
          <h3 className="wide">Rate your experience</h3>
          <Field label="Rating" required options={[[5, '★★★★★'], [4, '★★★★'], [3, '★★★'], [2, '★★'], [1, '★']]} {...bindReview('rating')} />
          <Field label="Your review" as="textarea" wide required maxLength="500" {...bindReview('text')} />
          <div><button className="btn" disabled={busy}>Submit review</button></div>
        </form>}
      </>}
    </section>
  </>;
}
