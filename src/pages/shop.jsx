// Store, product page, wishlist, cart, checkout and order pages.
import { useEffect, useState } from 'react';
import { api, useApp, useLoad, useForm, useAction, go, Link, Icon, Field, Err, Spinner, Head, PageHero, Status, Reveal, rs, when, nice } from '../ui.jsx';
import { normalizeWishlist } from '../defaults.js';

function Card({ p }) {
  const { add, wish, toggleWish } = useApp();
  const liked = wish.includes(p.id);
  return <article className="card product">
    <Link to={'/product/' + p.id} className="pimg">{p.image && <img src={'/uploads/' + p.image} alt={p.name} loading="lazy" />}{p.off > 0 && <span className="badge">{p.off}% OFF</span>}</Link>
    <button className={'wish' + (liked ? ' on' : '')} onClick={() => toggleWish(p.id)} aria-label="Wishlist" aria-pressed={liked}><Icon name="heart" size={18} /></button>
    <small className="muted">{p.brand}</small>
    <h3><Link to={'/product/' + p.id}>{p.name}</Link></h3>
    <p className="price"><b>{rs(p.sale_price)}</b> {p.off > 0 && <s>{rs(p.price)}</s>}</p>
    <p className={p.stock > 0 ? 'stock' : 'stock out'}>{p.stock > 5 ? 'In stock' : p.stock > 0 ? `Only ${p.stock} left` : 'Out of stock'}</p>
    <div className="row"><button className="btn ghost dk sm" disabled={!p.stock} onClick={() => add(p.id)}>Add to Cart</button><button className="btn sm" disabled={!p.stock} onClick={() => add(p.id, 1, true)}>Buy Now</button></div>
  </article>;
}

export function Shop() {
  const [f, bind, set] = useForm(Object.fromEntries(new URLSearchParams(location.search)));
  const cats = useLoad('/api/shop/categories').data;
  const { data, error, loading } = useLoad('/api/shop/products?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v)));
  return <>
    <PageHero title="Accessories">Covers, chargers, audio and more.</PageHero>
    <section className="section wrap">
      <div className="chips">
        <button className={'catchip' + (!f.category ? ' on' : '')} onClick={() => set(x => ({ ...x, category: '' }))}>All</button>
        {cats?.map(c => <button key={c.id} className={'catchip' + (f.category === c.name ? ' on' : '')} onClick={() => set(x => ({ ...x, category: c.name }))}>{c.name}</button>)}
      </div>
      <div className="filters card">
        <Field label="Search" type="search" placeholder="Search products" {...bind('q')} />
        <Field label="Min price" type="number" min="0" {...bind('min')} />
        <Field label="Max price" type="number" min="0" {...bind('max')} />
        <Field label="Sort by" options={[['low', 'Price: low to high'], ['high', 'Price: high to low'], ['discount', 'Biggest discount'], ['name', 'Name']]} {...bind('sort')} />
        <label className="check"><input type="checkbox" checked={!!f.stock} onChange={e => set(x => ({ ...x, stock: e.target.checked ? '1' : '' }))} /> In stock only</label>
      </div>
      <Err>{error}</Err>
      {!data ? <Spinner /> : data.length ? <div className="grid four" aria-busy={loading}>{data.map(p => <Card key={p.id} p={p} />)}</div> : <p className="empty">No products match these filters.</p>}
    </section>
  </>;
}

export function Product({ id }) {
  const { data: p, error } = useLoad('/api/shop/products/' + id);
  const { add, wish, toggleWish } = useApp();
  const [at, setAt] = useState(0), [qty, setQty] = useState(1);
  if (error) return <div className="wrap section center"><Err>{error}</Err><Link className="btn" to="/accessories">Back to store</Link></div>;
  if (!p) return <Spinner />;
  return <section className="section wrap">
    <div className="productpage">
      <div><div className="gallery">{p.images[at] && <img src={'/uploads/' + p.images[at].file} alt={p.name} />}</div>
        <div className="thumbs">{p.images.map((im, i) => <button key={im.id} className={i === at ? 'on' : ''} onClick={() => setAt(i)} aria-label={'Image ' + (i + 1)}><img src={'/uploads/' + im.file} alt="" /></button>)}</div></div>
      <div>
        <Link to={'/accessories?category=' + encodeURIComponent(p.category)} className="eyebrow">{p.category}</Link>
        <h1>{p.name}</h1><p className="muted">{p.brand}</p>
        <p className="price big"><b>{rs(p.sale_price)}</b> {p.off > 0 && <><s>{rs(p.price)}</s> <span className="badge static">{p.off}% OFF</span></>}</p>
        <p className={p.stock ? 'stock' : 'stock out'}>{p.stock ? `In stock (${p.stock} available)` : 'Out of stock'}</p>
        <p className="pre">{p.description}</p>
        <div className="row"><input className="qty" type="number" aria-label="Quantity" min="1" max={Math.min(p.stock, 20)} value={qty} onChange={e => setQty(+e.target.value)} />
          <button className="btn ghost dk" disabled={!p.stock} onClick={() => add(p.id, qty)}>Add to Cart</button>
          <button className="btn" disabled={!p.stock} onClick={() => add(p.id, qty, true)}>Buy Now</button>
          <button className={'wish inline' + (wish.includes(p.id) ? ' on' : '')} onClick={() => toggleWish(p.id)} aria-label="Wishlist"><Icon name="heart" /></button></div>
      </div>
    </div>
    {p.related.length > 0 && <Reveal><Head title="Related products" /><div className="grid four">{p.related.map(r => <Card key={r.id} p={r} />)}</div></Reveal>}
  </section>;
}

export function Wishlist() {
  const { wish } = useApp();
  const { data: raw, error, reload } = useLoad('/api/wishlist');
  useEffect(() => { reload(); }, [wish.length]);
  // If the wishlist cannot be loaded, show it as empty rather than spinning forever.
  const data = raw ? normalizeWishlist(raw) : error ? [] : null;
  return <><PageHero title="Wishlist" /><section className="section wrap">{!data ? <Spinner /> : data.length ? <div className="grid four">{data.map(p => <Card key={p.id} p={p} />)}</div> : <p className="empty">Your wishlist is empty. <Link to="/accessories">Browse accessories</Link></p>}</section></>;
}

const Totals = ({ c }) => <>
  <p className="line"><span>Subtotal</span><b>{rs(c.subtotal)}</b></p>
  {c.discount > 0 && <p className="line ok"><span>Coupon {c.coupon}</span><b>- {rs(c.discount)}</b></p>}
  <p className="line"><span>Delivery</span><b>{c.delivery ? rs(c.delivery) : 'FREE'}</b></p>
  <p className="line total"><span>Total payable</span><b>{rs(c.total)}</b></p>
</>;

const savedCoupon = { get: () => { try { return sessionStorage.coupon || ''; } catch { return ''; } }, set: v => { try { sessionStorage.coupon = v; } catch {} } };

function useCart() {
  const { setCart, cart } = useApp();
  const [coupon, setCoupon] = useState(savedCoupon.get);
  const refresh = () => api('/api/cart?coupon=' + encodeURIComponent(coupon)).then(setCart);
  useEffect(() => { savedCoupon.set(coupon); refresh().catch(() => {}); }, [coupon]);
  return { c: cart, coupon, setCoupon, setCart, refresh };
}

export function Cart() {
  const { c, coupon, setCoupon, setCart } = useCart();
  const { say } = useApp();
  const [code, setCode] = useState(coupon);
  const update = (id, qty) => api('/api/cart', { product_id: id, qty, coupon }).then(setCart, e => say(e.message, true));
  if (!c) return <Spinner />;
  return <><PageHero title="Shopping Cart" />
    <section className="section wrap">{!c.items.length ? <p className="empty">Your cart is empty. <Link to="/accessories">Shop accessories</Link></p> :
      <div className="booking">
        <div>{c.items.map(i => <div className="card cartrow" key={i.id}>
          <img src={'/uploads/' + i.image} alt="" />
          <div><Link to={'/product/' + i.id}><b>{i.name}</b></Link><p>{rs(i.sale_price)}</p>{i.qty > i.stock && <Err>Only {i.stock} available</Err>}</div>
          <div className="stepper"><button onClick={() => update(i.id, i.qty - 1)} aria-label="Decrease">−</button><span>{i.qty}</span><button onClick={() => update(i.id, i.qty + 1)} aria-label="Increase">+</button></div>
          <b>{rs(i.sale_price * i.qty)}</b>
          <button className="linkbtn" onClick={() => update(i.id, 0)}>Remove</button>
        </div>)}</div>
        <aside className="card summary"><h3>Order summary</h3>
          <form className="row" onSubmit={e => { e.preventDefault(); setCoupon(code.trim()); }}><input className="grow" placeholder="Coupon code" aria-label="Coupon code" value={code} onChange={e => setCode(e.target.value)} /><button className="btn ghost dk sm">Apply</button></form>
          <Err>{c.couponError}</Err><Totals c={c} />
          {c.freeAbove > 0 && c.delivery > 0 && <p className="note">Free delivery on orders from {rs(c.freeAbove)}.</p>}
          <Link to="/checkout" className="btn full">Proceed to checkout</Link>
        </aside>
      </div>}
    </section></>;
}

/** Opens Razorpay Checkout. The order is marked paid only after the server verifies it. */
function payWithUpi(payment, code) {
  return new Promise((resolve, reject) => {
    const open = () => new window.Razorpay({
      ...payment, currency: 'INR', description: 'Order ' + code, theme: { color: '#1668ff' },
      method: { upi: true, card: false, netbanking: false, wallet: false, emi: false, paylater: false },
      handler: r => api('/api/payments/verify', r).then(resolve, reject),
      modal: { ondismiss: () => reject(new Error('Payment was not completed')) },
    }).open();
    if (window.Razorpay) return open();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = open; s.onerror = () => { s.remove(); reject(new Error('Could not load the payment window')); };
    document.body.append(s);
  });
}

export function Checkout() {
  const { c, coupon, refresh } = useCart();
  const { site, say, reload } = useApp();
  const u = site.user || {};
  const [f, bind, set] = useForm({ name: u.name, phone: u.phone, whatsapp: u.whatsapp, email: u.email });
  const account = useLoad(site.user ? '/api/account' : null).data;
  const [method, setMethod] = useState('');
  const { busy, error, act } = useAction();
  if (!c) return <Spinner />;
  if (!c.items.length && !busy) return <p className="empty section">Your cart is empty. <Link to="/accessories">Shop accessories</Link></p>;
  const chosen = method || (c.methods.cod ? 'cod' : c.methods.upi ? 'upi' : '');
  const submit = act(async () => {
    let r;
    try { r = await api('/api/orders', { ...f, method: chosen, coupon, quoted_total: c.total }); }
    catch (e) { await refresh(); throw e; }
    savedCoupon.set('');
    if (r.payment) await payWithUpi(r.payment, r.code).catch(e => say(e.message, true));
    await reload(); go('/order/' + r.code);
  });
  return <><PageHero title="Checkout" />
    <section className="section wrap"><form className="booking" onSubmit={submit}>
      <div>
        <fieldset className="card formgrid"><legend>Customer Details</legend>
          {account?.addresses.length > 0 && <Field label="Use a saved address" wide options={account.addresses.map(a => [a.id, `${a.label || 'Address'}: ${a.address}, ${a.city} ${a.pincode}`])}
            value="" onChange={e => { const a = account.addresses.find(x => x.id === +e.target.value); if (a) set(x => ({ ...x, address: [a.address, a.area].filter(Boolean).join(', '), city: a.city, pincode: a.pincode })); }} />}
          <Field label="Full Name" required {...bind('name')} />
          <Field label="Mobile Number" type="tel" required {...bind('phone')} />
          <Field label="WhatsApp Number" type="tel" required {...bind('whatsapp')} />
          <Field label="Email (Optional)" type="email" {...bind('email')} />
          <Field label="Complete Delivery Address" as="textarea" wide required {...bind('address')} />
          <Field label="City" required {...bind('city')} />
          <Field label="Pincode" required inputMode="numeric" maxLength="6" {...bind('pincode')} />
        </fieldset>
        <fieldset className="card"><legend>Payment Method</legend>
          {[['cod', 'Cash on Delivery (COD)', c.methods.cod], ['upi', 'Pay with UPI', c.methods.upi]].map(([v, label, on]) =>
            <label key={v} className={'pay' + (chosen === v ? ' on' : '')}><input type="radio" name="method" disabled={!on} checked={chosen === v} onChange={() => setMethod(v)} /> {label}{!on && <span className="muted"> — not available right now</span>}</label>)}
        </fieldset>
      </div>
      <aside className="card summary"><h3>Order summary</h3>
        {c.items.map(i => <p className="line" key={i.id}><span>{i.name} × {i.qty}</span><span>{rs(i.sale_price * i.qty)}</span></p>)}<hr />
        <Totals c={c} /><Err>{c.couponError || error}</Err>
        <button className="btn full" disabled={busy || !chosen}>{busy ? 'Placing order…' : chosen === 'upi' ? `Pay ${rs(c.total)}` : 'Place order'}</button>
      </aside>
    </form></section></>;
}

const PAYMENT = { pending: 'Payment pending', paid: 'Paid', failed: 'Not paid', refund_due: 'Refund due', refunded: 'Refunded' };
export function OrderCard({ o }) {
  const steps = ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
  const current = steps.indexOf(o.status);
  return <div className="card">
    <div className="row between"><h3>{o.code}</h3><Status v={o.status} /></div>
    <p className="muted">{when(o.created_at)} · {o.method === 'cod' ? 'Cash on Delivery' : 'UPI'} · {PAYMENT[o.payment_status]}</p>
    {current >= 0 && <ol className="track">{steps.map((s, i) => <li key={s} className={i <= current ? 'done' : ''}><i />{nice(s)}</li>)}</ol>}
    {(o.courier || o.tracking_no || o.delivery_status) && <p>Delivery: {[o.courier, o.tracking_no, o.delivery_status].filter(Boolean).join(' · ')}</p>}
    {o.items.map((i, k) => <p className="line" key={k}><span>{i.name} × {i.qty}</span><span>{rs(i.price * i.qty)}</span></p>)}
    <hr />{o.discount > 0 && <p className="line"><span>Discount</span><span>- {rs(o.discount)}</span></p>}
    <p className="line"><span>Delivery</span><span>{rs(o.delivery)}</span></p><p className="line total"><span>Total</span><b>{rs(o.total)}</b></p>
    <p className="muted">Deliver to: {o.name}, {o.address}, {o.city} {o.pincode}</p>
  </div>;
}

export function Order({ code }) {
  const { data: o, error, reload } = useLoad('/api/orders/' + code, 30000);
  const { busy, error: payError, act } = useAction();
  if (error) return <div className="wrap section center"><Err>{error}</Err><Link className="btn" to="/orders">Track an order</Link></div>;
  if (!o) return <Spinner />;
  const unpaid = o.status === 'awaiting_payment';
  return <section className="section wrap narrow">
    <div className="center"><div className={'tick' + (unpaid || o.status === 'cancelled' ? ' wait' : '')}><Icon name={unpaid ? 'tag' : 'check'} size={44} /></div>
      <h1>{unpaid ? 'Payment pending' : o.status === 'cancelled' ? 'Order cancelled' : 'Order Confirmed'}</h1><p className="code">{o.code}</p>
      {unpaid && <><p>Your items are reserved for 30 minutes. If money was debited, this page updates once the gateway confirms it.</p>
        <Err>{payError}</Err><button className="btn" disabled={busy} onClick={act(async () => { const r = await api(`/api/orders/${code}/pay`, {}); await payWithUpi(r.payment, code); await reload(); })}>Pay now</button></>}
    </div>
    <OrderCard o={o} />
    <p className="center"><Link to="/accessories" className="btn ghost dk">Continue shopping</Link></p>
  </section>;
}

export function MyOrders() {
  const { site } = useApp();
  const account = useLoad(site.user ? '/api/account' : null).data;
  const [f, bind] = useForm(), [found, setFound] = useState();
  const { busy, error, act } = useAction();
  return <><PageHero title="My Orders">Track your accessories orders.</PageHero>
    <section className="section wrap narrow">
      <form className="card formgrid" onSubmit={act(async () => { setFound(null); setFound(await api('/api/orders/track', f)); })}>
        <Field label="Order ID" placeholder="ORD-XXXXXXXX" required {...bind('code')} /><Field label="Mobile Number" type="tel" required {...bind('phone')} />
        <div className="wide"><Err>{error}</Err><button className="btn" disabled={busy}>Track order</button></div>
      </form>
      {found && <OrderCard o={found} />}
      {account ? <><h2>Your order history</h2>{account.orders.length ? account.orders.map(o => <OrderCard key={o.code} o={o} />) : <p className="empty">No orders yet.</p>}</>
        : <p className="center"><Link to="/account">Sign in</Link> to see all your orders.</p>}
    </section></>;
}
