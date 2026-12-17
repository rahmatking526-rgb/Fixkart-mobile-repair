// Admin dashboard: every management screen.
import { useState } from 'react';
import { api, useApp, useLoad, useForm, useAction, go, Link, Field, Err, Spinner, Status, readImage, rs, when, nice } from '../ui.jsx';

const SIDE = [['', 'Overview'], ['bookings', 'Repair Bookings'], ['pricing', 'Repair Pricing'], ['delivery', 'Pickup & Delivery'], ['products', 'Products'], ['categories', 'Categories'], ['coupons', 'Coupons'], ['orders', 'Orders'], ['customers', 'Customers'], ['reviews', 'Reviews'], ['notifications', 'Notifications'], ['settings', 'Settings']];

function Login() {
  const { reload } = useApp();
  const [f, bind] = useForm(), { busy, error, act } = useAction();
  return <section className="dark section" style={{ minHeight: '100vh' }}><div className="wrap slim">
    <form className="card formgrid one" style={{ color: '#05070d' }} onSubmit={act(async () => { await api('/api/admin/login', f); await reload(); })}>
      <h2>Admin Login</h2>
      <Field label="Username" autoComplete="username" required {...bind('username')} />
      <Field label="Password" type="password" autoComplete="current-password" required {...bind('password')} />
      <Err>{error}</Err><button className="btn full" disabled={busy}>Sign in</button><Link to="/">← Back to website</Link>
    </form></div></section>;
}

export function Admin() {
  const { site, path, reload } = useApp();
  if (!site.admin) return <Login />;
  const section = path.split('/')[2] || '';
  const Page = { '': Overview, bookings: Bookings, pricing: Pricing, delivery: Delivery, products: Products, categories: Categories, coupons: Coupons, orders: Orders, customers: Customers, reviews: Reviews, notifications: Notifications, settings: Settings }[section] || Overview;
  return <div className="admin">
    <aside className="side"><h3>{site.business.name} Admin</h3>
      {SIDE.map(([k, label]) => <Link key={k} to={'/admin' + (k && '/' + k)} className={section === k ? 'on' : ''}>{label}</Link>)}
      <Link to="/">View website</Link>
      <button onClick={async () => { await api('/api/admin/logout', {}); await reload(); }}>Sign out ({site.admin.username})</button>
    </aside>
    <main className="amain" key={section}><h1>{SIDE.find(s => s[0] === section)?.[1]}</h1><Page /></main>
  </div>;
}

const Table = ({ head, rows, onRow }) => <div className="card scroll"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map(([key, ...cells]) => <tr key={key} className={onRow ? 'click' : ''} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(key)} onKeyDown={e => e.key === 'Enter' && onRow?.(key)}>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
  {!rows.length && <p className="empty">Nothing here yet.</p>}</div>;

const Drawer = ({ onClose, children }) => <div className="modal" onClick={e => e.target === e.currentTarget && onClose()}><div className="drawer" role="dialog" aria-modal="true"><button className="btn ghost dk sm" onClick={onClose}>✕ Close</button>{children}</div></div>;

function Overview() {
  const { data, reload } = useLoad('/api/admin/stats', 30000);
  if (!data) return <Spinner />;
  return <>
    <div className="grid stats">{[['Total Repair Bookings', data.totalBookings], ['Pending Repair Bookings', data.pendingBookings], ['Devices Picked Up', data.pickedUp], ['Devices Under Repair', data.underRepair], ['Completed Repairs', data.completed], ['Accessories Orders', data.totalOrders], ['Pending Orders', data.pendingOrders], ['Total Revenue', rs(data.revenue)]].map(([l, v]) => <div className="card" key={l}><span className="muted">{l}</span><b>{v}</b></div>)}</div>
    <p className="muted">Revenue = delivered repairs ({rs(data.repairRevenue)}) + paid accessory orders ({rs(data.shopRevenue)}).</p>
    {data.refundsDue > 0 && <p className="error">{data.refundsDue} order(s) need a refund. <Link to="/admin/orders">Open orders</Link></p>}
    <h3>Latest bookings</h3><Table head={['ID', 'Customer', 'Device', 'Status', 'Booked']} onRow={() => go('/admin/bookings')} rows={data.recent.map(b => [b.code, b.code, b.name, `${b.brand} ${b.model}`, <Status v={b.status} />, when(b.created_at)])} />
    {data.lowStock.length > 0 && <><h3>Low stock</h3><Table head={['Product', 'Stock']} rows={data.lowStock.map(p => [p.id, p.name, p.stock])} /></>}
    <h3>Customer messages</h3><Table head={['Name', 'Mobile', 'Message', '']} rows={data.messages.map(m => [m.id, m.name, <a href={'tel:' + m.phone}>{m.phone}</a>, m.message, <button className="linkbtn" onClick={async () => { await api(`/api/admin/messages/${m.id}/done`, {}); reload(); }}>Done</button>])} />
  </>;
}

/* ---------- bookings ---------- */
function Bookings() {
  const [f, bind] = useForm(), [open, setOpen] = useState();
  const statuses = ['Booking Confirmed', 'Pickup Scheduled', 'Device Picked Up', 'Received at Repair Center', 'Device Inspection', 'Estimate Generated', 'Customer Approval Pending', 'Repair in Progress', 'Repair Completed', 'Out for Delivery', 'Successfully Delivered', 'Cancelled'];
  const { data, reload } = useLoad('/api/admin/bookings?' + new URLSearchParams(f), 30000);
  return <>
    <div className="card formgrid"><Field label="Search Booking ID, name or mobile" type="search" {...bind('q')} /><Field label="Status" options={statuses} {...bind('status')} /></div>
    {!data ? <Spinner /> : <Table head={['Booking ID', 'Customer', 'Device / Repair', 'Pickup', 'Status']} onRow={setOpen}
      rows={data.map(b => [b.id, b.code, <>{b.name}<br />{b.phone}</>, <>{b.brand} {b.model}<br /><span className="muted">{b.category}</span></>, <>{b.pickup_date}<br />{b.slot}</>, <Status v={b.status} />])} />}
    {open && <BookingDrawer id={open} onClose={() => { setOpen(null); reload(); }} />}
  </>;
}

function BookingDrawer({ id, onClose }) {
  const { data } = useLoad('/api/admin/bookings/' + id);
  return <Drawer onClose={onClose}>{data ? <BookingEditor initial={data} /> : <Spinner />}</Drawer>;
}

function BookingEditor({ initial }) {
  const { say } = useApp();
  const [b, setB] = useState(initial);
  const pick = x => ({ status: x.status, executive: x.executive, est_min: x.est_min, est_max: x.est_max, final_cost: x.final_cost, completion_notes: x.completion_notes, note: '', public_note: '' });
  const [f, bind, set] = useForm(pick(initial));
  const [offline, setOffline] = useState(false);
  const { busy, error, act } = useAction();
  const save = async extra => {
    // Send only what was edited, so a customer's approval or another admin's change is not overwritten.
    const before = pick(b), changes = {};
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (String(v ?? '') !== String(before[k] ?? '')) changes[k] = v;
    const next = await api('/api/admin/bookings/' + b.id, { ...changes, approved_offline: offline });
    setB(next); set(pick(next)); setOffline(false); say('Booking updated');
  };
  return <>
    <h2>{b.code}</h2><Status v={b.status} />
    <div className="card"><h3>Customer</h3><p>{b.name}<br /><a href={'tel:' + b.phone}>{b.phone}</a> · <a href={'https://wa.me/91' + b.whatsapp} target="_blank" rel="noreferrer">WhatsApp {b.whatsapp}</a><br />{b.email}</p>
      <h3>Pickup address</h3><p>{b.house}, {b.address}, {b.area}, {b.city}, {b.state} - {b.pincode}<br /><b>{b.pickup_date}, {b.slot}</b></p>
      <h3>Device</h3><p>{b.brand} {b.model} {b.color && `· ${b.color}`} {b.imei && `· IMEI ${b.imei}`}</p>
      <h3>Problem: {b.category}</h3><p className="pre">{b.description}</p>
      <div className="thumbs">{b.images.map(i => <a key={i.id} href={'/api/admin/booking-images/' + i.id} target="_blank" rel="noreferrer"><img src={'/api/admin/booking-images/' + i.id} alt="Problem" style={{ width: 100, height: 100 }} /></a>)}</div>
      <p className="muted">Pickup {rs(b.pickup_fee)} · Delivery {rs(b.delivery_fee)}{b.approval && ` · Customer approval: ${b.approval}`}</p></div>
    <form className="card formgrid" onSubmit={act(() => save())}>
      <Field label="Booking status" options={b.statuses} {...bind('status')} />
      <Field label="Pickup executive" {...bind('executive')} />
      <Field label="Estimate minimum (₹)" type="number" min="0" {...bind('est_min')} />
      <Field label="Estimate maximum (₹)" type="number" min="0" {...bind('est_max')} />
      <Field label="Final repair cost (₹)" type="number" min="0" {...bind('final_cost')} />
      <Field label="Note shown to customer" {...bind('public_note')} />
      <Field label="Repair completion notes" as="textarea" wide {...bind('completion_notes')} />
      <Field label="Add internal note (admin only)" as="textarea" wide {...bind('note')} />
      {['pending', 'declined'].includes(b.approval) && <label className="check wide"><input type="checkbox" checked={offline} onChange={e => setOffline(e.target.checked)} /> Customer approved by phone</label>}
      <div className="wide"><Err>{error}</Err><div className="row"><button className="btn" disabled={busy}>Save changes</button>
        {b.status !== 'Successfully Delivered' && b.status !== 'Cancelled' && <button type="button" className="btn ghost dk" disabled={busy} onClick={act(() => confirm('Mark this device as delivered?') && save({ status: 'Successfully Delivered' }))}>Mark as delivered</button>}</div></div>
    </form>
    <div className="card"><h3>Internal notes</h3>{b.notes.map((n, i) => <p key={i}>{n.note}<br /><small className="muted">{n.author} · {when(n.created_at)}</small></p>)}
      <h3>History</h3>{b.history.map((h, i) => <p key={i}>{h.status}{h.note && ` — ${h.note}`} <small className="muted">{when(h.created_at)}</small></p>)}</div>
  </>;
}

/* ---------- generic table editor ---------- */
/** fields: [name, label, type, options]. type: text | number | bool | date | select */
function Crud({ table, title, fields, onChange }) {
  const { say, site } = useApp();
  const owner = site.admin.role === 'owner';
  const { data, reload } = useLoad('/api/admin/table/' + table);
  const blank = Object.fromEntries(fields.filter(f => f[2] === 'bool').map(f => [f[0], 1]));
  const [f, bind, set] = useForm(blank);
  const { busy, error, act, setError } = useAction();
  const done = async () => { set(blank); await reload(); onChange?.(); };
  const show = (row, [name, , type, options]) => type === 'bool' ? (row[name] ? 'Yes' : 'No') : type === 'select' ? options.find(o => String(o[0]) === String(row[name]))?.[1] ?? row[name] : row[name] ?? '—';
  return <section>
    {title && <h2>{title}</h2>}
    {owner && <form className="card formgrid" onSubmit={act(async () => { await api(`/api/admin/table/${table}${f.id ? '/' + f.id : ''}`, f, f.id ? 'PUT' : 'POST'); say('Saved'); await done(); })}>
      {fields.map(([name, label, type = 'text', options]) => type === 'bool'
        ? <label className="check" key={name}><input type="checkbox" checked={!!f[name]} onChange={e => set(x => ({ ...x, [name]: e.target.checked ? 1 : 0 }))} /> {label}</label>
        : <Field key={name} label={label} type={type === 'select' ? undefined : type} min={type === 'number' ? 0 : undefined} options={options} {...bind(name)} />)}
      <div className="wide row"><button className="btn sm" disabled={busy}>{f.id ? 'Save changes' : 'Add'}</button>{f.id && <button type="button" className="btn ghost dk sm" onClick={() => set(blank)}>Cancel</button>}<Err>{error}</Err></div>
    </form>}
    {data && <Table head={[...fields.map(x => x[1]), '']} rows={data.map(r => [r.id, ...fields.map(x => show(r, x)), owner && <span className="row"><button className="linkbtn" onClick={() => { setError(''); set(r); scrollTo(0, 0); }}>Edit</button>
      <button className="linkbtn" onClick={act(async () => { if (!confirm('Delete this entry?')) return; await api(`/api/admin/table/${table}/${r.id}`, null, 'DELETE'); await done(); })}>Delete</button></span>])} />}
  </section>;
}

function Pricing() {
  const [tab, setTab] = useState('Prices'), [version, setVersion] = useState(0);
  const brands = useLoad('/api/admin/table/brands?v=' + version).data || [];
  const models = useLoad('/api/admin/table/models?v=' + version).data || [];
  const cats = useLoad('/api/admin/table/repair_categories?v=' + version).data || [];
  const changed = () => setVersion(v => v + 1);
  const brandName = id => brands.find(b => b.id === id)?.name;
  return <>
    <div className="chips">{['Prices', 'Models', 'Brands', 'Repair categories'].map(t => <button key={t} className={'catchip' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>{t}</button>)}</div>
    {tab === 'Prices' && <Crud key="p" table="repair_prices" fields={[['model_id', 'Model', 'select', models.map(m => [m.id, `${brandName(m.brand_id)} ${m.name}`])], ['category_id', 'Repair category', 'select', cats.map(c => [c.id, c.name])], ['price_min', 'Price from (₹)', 'number'], ['price_max', 'Price to (₹)', 'number']]} />}
    {tab === 'Models' && <Crud key="m" table="models" onChange={changed} fields={[['brand_id', 'Brand', 'select', brands.map(b => [b.id, b.name])], ['name', 'Model name']]} />}
    {tab === 'Brands' && <Crud key="b" table="brands" onChange={changed} fields={[['name', 'Brand name']]} />}
    {tab === 'Repair categories' && <Crud key="c" table="repair_categories" onChange={changed} fields={[['name', 'Name'], ['description', 'Description'], ['sort', 'Order', 'number'], ['active', 'Active', 'bool']]} />}
  </>;
}

/* ---------- settings forms ---------- */
function SettingForm({ name, initial, fields, title, note }) {
  const { say, reload, site } = useApp();
  const [f, bind, set] = useForm(initial);
  const { busy, error, act } = useAction();
  return <form className="card formgrid" onSubmit={act(async () => { await api('/api/admin/settings/' + name, f, 'PUT'); await reload(); say('Saved'); })}>
    <h3 className="wide">{title}</h3>{note && <p className="wide note">{note}</p>}
    {fields.map(([key, label, type = 'number']) => type === 'bool'
      ? <label className="check" key={key}><input type="checkbox" checked={!!f[key]} onChange={e => set(x => ({ ...x, [key]: e.target.checked ? 1 : 0 }))} /> {label}</label>
      : <Field key={key} label={label} type={type === 'area' ? undefined : type} as={type === 'area' ? 'textarea' : 'input'} rows={type === 'area' ? 6 : undefined} wide={type === 'area'} {...bind(key)} />)}
    <div className="wide"><Err>{error}</Err><button className="btn sm" disabled={busy || site.admin.role !== 'owner'}>Save</button></div>
  </form>;
}

function Delivery() {
  const { site } = useApp();
  return <>
    <SettingForm name="repairCharges" title="Repair pickup & delivery charges" initial={site.repairCharges} note="If a combined charge is set it replaces the separate pickup and delivery charges. Leave it empty to charge them separately. Put 0 in a threshold to turn it off."
      fields={[['pickup', 'Pickup charge (₹)'], ['delivery', 'Delivery charge (₹)'], ['combined', 'Combined pickup + delivery (₹)'], ['freePickupAbove', 'Free pickup on repairs from (₹)'], ['freeDeliveryAbove', 'Free delivery on repairs from (₹)'], ['minBooking', 'Minimum repair amount (₹)'], ['freeDelivery', 'Always free delivery', 'bool'], ['onlyServiceAreas', 'Accept bookings only from the service areas below', 'bool']]} />
    <SettingForm name="shopCharges" title="Accessories delivery" initial={site.shopCharges} fields={[['deliveryFee', 'Delivery charge (₹)'], ['freeAbove', 'Free delivery from (₹)'], ['codEnabled', 'Allow Cash on Delivery', 'bool']]} />
    <Crud table="areas" title="Service areas" fields={[['name', 'Area name'], ['pincode', 'Pincode'], ['pickup_fee', 'Pickup (₹)', 'number'], ['delivery_fee', 'Delivery (₹)', 'number'], ['combined_fee', 'Combined (₹)', 'number'], ['active', 'Serviceable', 'bool']]} />
    <Crud table="slots" title="Pickup time slots" fields={[['label', 'Time slot'], ['sort', 'Order', 'number'], ['active', 'Active', 'bool']]} />
  </>;
}
const Categories = () => <Crud table="categories" fields={[['name', 'Category name'], ['sort', 'Order', 'number'], ['active', 'Active', 'bool']]} />;
const Coupons = () => <Crud table="coupons" fields={[['code', 'Code'], ['type', 'Type', 'select', [['percent', 'Percent off'], ['flat', 'Flat ₹ off']]], ['value', 'Value', 'number'], ['min_subtotal', 'Minimum order (₹)', 'number'], ['max_discount', 'Max discount (₹)', 'number'], ['usage_limit', 'Usage limit', 'number'], ['expires', 'Expires', 'date'], ['active', 'Active', 'bool']]} />;

/* ---------- products ---------- */
function Products() {
  const { say, site } = useApp();
  const owner = site.admin.role === 'owner';
  const { data, reload } = useLoad('/api/admin/products');
  const cats = useLoad('/api/admin/table/categories').data || [];
  const [edit, setEdit] = useState();
  const act = async fn => { try { await fn(); await reload(); } catch (e) { say(e.message, true); } };
  return <>
    {owner && <p><button className="btn sm" onClick={() => setEdit({ active: 1, stock: 0, images: [] })}>+ Add product</button></p>}
    {!data ? <Spinner /> : <Table head={['', 'Product', 'Price', 'Stock', 'Status', '']} rows={data.map(p => [p.id,
      p.image ? <img src={'/uploads/' + p.image} alt="" width="48" height="48" /> : '—', <>{p.name}<br /><span className="muted">{p.brand}</span></>, <>{rs(p.sale_price)} <s className="muted">{rs(p.price)}</s></>,
      <input key={p.stock} className="qty" type="number" min="0" aria-label={'Stock for ' + p.name} defaultValue={p.stock} onBlur={e => +e.target.value !== p.stock && act(async () => { await api(`/api/admin/products/${p.id}/stock`, { stock: e.target.value }); say('Stock updated'); })} />,
      p.active ? (p.stock ? 'Live' : 'Out of stock') : 'Hidden',
      <span className="row"><button className="linkbtn" onClick={() => act(() => api(`/api/admin/products/${p.id}/stock`, { stock: 0 }))}>Out of stock</button>
        {owner && <><button className="linkbtn" onClick={() => setEdit(p)}>Edit</button><button className="linkbtn" onClick={() => confirm('Delete this product?') && act(() => api('/api/admin/products/' + p.id, null, 'DELETE'))}>Delete</button></>}</span>])} />}
    {edit && <Drawer onClose={() => setEdit(null)}><ProductForm p={edit} cats={cats} done={() => { setEdit(null); reload(); say('Product saved'); }} /></Drawer>}
  </>;
}

function ProductForm({ p, cats, done }) {
  const [f, bind, set] = useForm(p);
  const [added, setAdded] = useState([]), [removed, setRemoved] = useState([]);
  const { busy, error, act, setError } = useAction();
  const pick = async e => { try { const list = await Promise.all([...e.target.files].slice(0, 8).map(readImage)); setAdded(a => [...a, ...list].slice(0, 8)); } catch (x) { setError(x.message); } e.target.value = ''; };
  return <form className="card formgrid" onSubmit={act(async () => { await api('/api/admin/products' + (p.id ? '/' + p.id : ''), { ...f, new_images: added, remove_images: removed }, p.id ? 'PUT' : 'POST'); done(); })}>
    <h3 className="wide">{p.id ? 'Edit product' : 'New product'}</h3>
    <Field label="Product name" required wide {...bind('name')} />
    <Field label="Brand" required {...bind('brand')} />
    <Field label="Category" required options={cats.map(c => [c.id, c.name])} {...bind('category_id')} />
    <Field label="Original price (₹)" type="number" min="1" required {...bind('price')} />
    <Field label="Discounted price (₹)" type="number" min="1" required {...bind('sale_price')} />
    <Field label="Stock" type="number" min="0" required {...bind('stock')} />
    <label className="check"><input type="checkbox" checked={!!f.active} onChange={e => set(x => ({ ...x, active: e.target.checked ? 1 : 0 }))} /> Visible in store</label>
    <Field label="Description" as="textarea" rows="5" wide {...bind('description')} />
    <label className="field wide"><span>Images (up to 8)</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={pick} /></label>
    <div className="thumbs wide">{(p.images || []).filter(i => !removed.includes(i.id)).map(i => <button type="button" key={i.id} onClick={() => setRemoved([...removed, i.id])} aria-label="Remove image"><img src={'/uploads/' + i.file} alt="" />×</button>)}
      {added.map((s, i) => <button type="button" key={i} onClick={() => setAdded(added.filter((_, j) => j !== i))} aria-label="Remove new image"><img src={s} alt="" />×</button>)}</div>
    <div className="wide"><Err>{error}</Err><button className="btn" disabled={busy}>Save product</button></div>
  </form>;
}

/* ---------- orders ---------- */
function Orders() {
  const [f, bind] = useForm(), [open, setOpen] = useState();
  const { data, reload } = useLoad('/api/admin/orders?' + new URLSearchParams(f), 30000);
  return <>
    <div className="card formgrid"><Field label="Search Order ID, name or mobile" type="search" {...bind('q')} /><Field label="Status" options={['awaiting_payment', 'placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'].map(s => [s, nice(s)])} {...bind('status')} /></div>
    {!data ? <Spinner /> : <Table head={['Order ID', 'Customer', 'Total', 'Payment', 'Status', 'Placed']} onRow={setOpen} rows={data.map(o => [o.id, o.code, <>{o.name}<br />{o.phone}</>, rs(o.total), <>{o.method.toUpperCase()} <Status v={o.payment_status} /></>, <Status v={o.status} />, when(o.created_at)])} />}
    {open && <Drawer onClose={() => { setOpen(null); reload(); }}><OrderEditor id={open} /></Drawer>}
  </>;
}

function OrderEditor({ id }) {
  const { data } = useLoad('/api/admin/orders/' + id);
  return data ? <OrderForm initial={data} /> : <Spinner />;
}
function OrderForm({ initial }) {
  const { say, site } = useApp();
  const [o, setO] = useState(initial);
  const [f, bind, set] = useForm(initial);
  const { busy, error, act } = useAction();
  const apply = next => { setO(next); set(next); };
  const save = status => act(async () => { apply(await api('/api/admin/orders/' + o.id, { status: status || f.status, courier: f.courier, tracking_no: f.tracking_no, delivery_status: f.delivery_status })); say('Order updated'); });
  return <>
    <h2>{o.code}</h2><Status v={o.status} /> <Status v={o.payment_status} />
    <div className="card"><h3>Customer</h3><p>{o.name}<br />{o.phone} · WhatsApp {o.whatsapp}<br />{o.email}<br />{o.address}, {o.city} - {o.pincode}</p>
      <h3>Products</h3>{o.items.map(i => <p className="line" key={i.id}><span>{i.name} × {i.qty}</span><span>{rs(i.price * i.qty)}</span></p>)}
      <p className="line"><span>Discount {o.coupon}</span><span>- {rs(o.discount)}</span></p><p className="line"><span>Delivery</span><span>{rs(o.delivery)}</span></p><p className="line total"><span>Total</span><b>{rs(o.total)}</b></p>
      <h3>Payment: {o.method.toUpperCase()}</h3>{o.payments.map(p => <p key={p.id}>{p.status} · {p.gateway_payment_id || p.gateway_order_id} · {rs(p.amount)}</p>)}</div>
    <form className="card formgrid" onSubmit={save()}>
      <Field label="Order status" options={[...o.flow, 'cancelled', 'awaiting_payment'].map(s => [s, nice(s)])} {...bind('status')} />
      <Field label="Delivery status" {...bind('delivery_status')} />
      <Field label="Courier / delivery person" {...bind('courier')} />
      <Field label="Tracking number" {...bind('tracking_no')} />
      <div className="wide"><Err>{error}</Err><div className="row"><button className="btn" disabled={busy}>Save</button>
        {!['cancelled', 'delivered'].includes(o.status) && <button type="button" className="btn danger sm" onClick={e => confirm('Cancel this order and restock the items?') && save('cancelled')(e)}>Cancel order</button>}
        {['paid', 'refund_due'].includes(o.payment_status) && site.admin.role === 'owner' && <button type="button" className="btn ghost dk sm" disabled={busy} onClick={act(async () => { if (!confirm(`Refund ${rs(o.total)}?`)) return; apply(await api(`/api/admin/orders/${o.id}/refund`, {})); say('Refund recorded'); })}>Refund</button>}</div></div>
    </form>
    <div className="card"><h3>History</h3>{o.history.map((h, i) => <p key={i}>{nice(h.status)}{h.note && ` — ${h.note}`} <small className="muted">{when(h.created_at)}</small></p>)}</div>
  </>;
}

/* ---------- customers, reviews, notifications ---------- */
function Customers() {
  const [f, bind] = useForm(), [open, setOpen] = useState();
  const { data, reload } = useLoad('/api/admin/customers?' + new URLSearchParams(f));
  return <>
    <div className="card"><Field label="Search name or mobile" type="search" {...bind('q')} /></div>
    {!data ? <Spinner /> : <Table head={['Name', 'Mobile', 'Email', 'Repairs', 'Orders', 'Joined']} onRow={setOpen} rows={data.map(u => [u.id, u.name, u.phone, u.email, u.bookings, u.orders, when(u.created_at)])} />}
    {open && <Drawer onClose={() => { setOpen(null); reload(); }}><Customer id={open} /></Drawer>}
  </>;
}
function Customer({ id }) {
  const { data } = useLoad('/api/admin/customers/' + id);
  return data ? <CustomerForm c={data} /> : <Spinner />;
}
function CustomerForm({ c }) {
  const { say } = useApp();
  const [f, bind] = useForm({ name: c.name, whatsapp: c.whatsapp, email: c.email });
  const { busy, error, act } = useAction();
  return <><h2>{c.name}</h2><p>{c.phone}</p>
    <form className="card formgrid" onSubmit={act(async () => { await api('/api/admin/customers/' + c.id, f); say('Customer saved'); })}>
      <Field label="Name" required {...bind('name')} /><Field label="WhatsApp" {...bind('whatsapp')} /><Field label="Email" type="email" {...bind('email')} /><Field label="Reset password (optional)" type="password" autoComplete="new-password" {...bind('password')} />
      <div className="wide"><Err>{error}</Err><button className="btn sm" disabled={busy}>Save</button></div></form>
    <h3>Addresses</h3>{c.addresses.map(a => <p key={a.id}>{a.label}: {a.address}, {a.city} {a.pincode}</p>)}
    <h3>Repair history</h3><Table head={['ID', 'Device', 'Status']} rows={c.bookings.map(b => [b.id, b.code, `${b.brand} ${b.model}`, <Status v={b.status} />])} />
    <h3>Order history</h3><Table head={['ID', 'Total', 'Status']} rows={c.orders.map(o => [o.id, o.code, rs(o.total), <Status v={o.status} />])} />
  </>;
}
function Reviews() {
  const { data, reload } = useLoad('/api/admin/reviews');
  const { say, reload: refresh } = useApp();
  const act = async (url, body, method) => { try { await api(url, body, method); await reload(); await refresh(); } catch (e) { say(e.message, true); } };
  return <><p className="muted">Reviews come from customers whose repair was delivered. Only approved reviews appear on the website.</p>
    {data && <Table head={['Booking', 'Name', 'Rating', 'Review', '']} rows={data.map(r => [r.id, r.code, r.name, '★'.repeat(r.rating), r.text, <span className="row"><button className="linkbtn" onClick={() => act('/api/admin/reviews/' + r.id, { approved: !r.approved })}>{r.approved ? 'Hide' : 'Approve'}</button><button className="linkbtn" onClick={() => act('/api/admin/reviews/' + r.id, null, 'DELETE')}>Delete</button></span>])} />}</>;
}
function Notifications() {
  const { data } = useLoad('/api/admin/notifications', 15000);
  return <><p className="muted">Email and WhatsApp send only after you add their keys on the server (see README). "Not sent" means the channel is not configured or the customer gave no address.</p>
    {data && <Table head={['When', 'Event', 'Ref', 'Channel', 'To', 'Status']} rows={data.map(n => [n.id, when(n.created_at), n.event, n.ref, n.channel, n.recipient || '—', <span title={n.error || ''}><Status v={n.status} /></span>])} />}</>;
}

/* ---------- business settings ---------- */
function Settings() {
  const { site, say, reload } = useApp();
  const owner = site.admin.role === 'owner';
  const [pw, bindPw, setPw] = useForm();
  const { busy, error, act } = useAction();
  const logo = act(async e => { const file = e.target.files[0]; if (!file) return; await api('/api/admin/settings/business', { ...site.business, new_logo: await readImage(file) }, 'PUT'); await reload(); say('Logo updated'); });
  return <>
    {owner && <>
      <div className="card"><h3>Logo</h3>{site.business.logo && <img src={'/uploads/' + site.business.logo} alt="Current logo" style={{ maxHeight: 60 }} />}<input type="file" aria-label="Upload logo" accept="image/jpeg,image/png,image/webp" onChange={logo} /></div>
      <SettingForm name="business" title="Business details" initial={site.business} fields={[['name', 'Business name', 'text'], ['tagline', 'Tagline', 'text'], ['phone', 'Phone', 'text'], ['whatsapp', 'WhatsApp (with 91)', 'text'], ['email', 'Email', 'email'], ['mapQuery', 'Google Maps search (name or address)', 'text'], ['instagram', 'Instagram link', 'url'], ['facebook', 'Facebook link', 'url'], ['youtube', 'YouTube link', 'url'], ['address', 'Shop address', 'area'], ['hours', 'Business hours', 'area'], ['about', 'About Us', 'area']]} />
      <FaqEditor />
      <SettingForm name="pages" title="Policy pages" initial={site.pages} fields={[['privacy', 'Privacy Policy', 'area'], ['terms', 'Terms & Conditions', 'area'], ['refund', 'Refund & Cancellation', 'area'], ['shipping', 'Shipping & Delivery', 'area']]} />
      <Admins />
    </>}
    <form className="card formgrid" onSubmit={act(async () => { await api('/api/admin/password', pw); setPw({}); say('Password changed'); })}>
      <h3 className="wide">Change my password</h3><Field label="Current password" type="password" required {...bindPw('current')} /><Field label="New password (10+ characters)" type="password" required minLength="10" {...bindPw('password')} />
      <div className="wide"><Err>{error}</Err><button className="btn sm" disabled={busy}>Change password</button></div></form>
  </>;
}
function FaqEditor() {
  const { site, say, reload } = useApp();
  const [items, setItems] = useState(site.faqs);
  const { busy, error, act } = useAction();
  const edit = (i, k, v) => setItems(items.map((x, j) => j === i ? { ...x, [k]: v } : x));
  return <div className="card"><h3>FAQs</h3>{items.map((x, i) => <div className="formgrid one" key={i} style={{ marginBottom: 16 }}><input aria-label="Question" value={x.q} onChange={e => edit(i, 'q', e.target.value)} /><textarea aria-label="Answer" value={x.a} onChange={e => edit(i, 'a', e.target.value)} /><div><button className="linkbtn" onClick={() => setItems(items.filter((_, j) => j !== i))}>Remove</button></div></div>)}
    <Err>{error}</Err><div className="row"><button className="btn ghost dk sm" onClick={() => setItems([...items, { q: '', a: '' }])}>+ Add question</button><button className="btn sm" disabled={busy} onClick={act(async () => { await api('/api/admin/settings/faqs', { items }, 'PUT'); await reload(); say('FAQs saved'); })}>Save FAQs</button></div></div>;
}
function Admins() {
  const { data, reload } = useLoad('/api/admin/admins');
  const [f, bind, set] = useForm({ role: 'staff' });
  const { busy, error, act } = useAction();
  return <div className="card"><h3>Admin accounts</h3><p className="note">Staff can manage bookings, orders and stock. Only an owner can change prices, products, settings and refunds.</p>
    {data && <Table head={['Username', 'Role', '']} rows={data.map(a => [a.id, a.username, a.role, <button className="linkbtn" onClick={act(async () => { await api('/api/admin/admins/' + a.id, null, 'DELETE'); await reload(); })}>Remove</button>])} />}
    <form className="formgrid" onSubmit={act(async () => { await api('/api/admin/admins', f); set({ role: 'staff' }); await reload(); })}>
      <Field label="Username" required {...bind('username')} /><Field label="Password (10+)" type="password" autoComplete="new-password" required {...bind('password')} /><Field label="Role" options={['staff', 'owner']} {...bind('role')} />
      <div className="wide"><Err>{error}</Err><button className="btn sm" disabled={busy}>Add admin</button></div></form></div>;
}
