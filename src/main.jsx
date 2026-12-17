import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { api, Ctx, Link, Icon, Spinner, go, useApp } from './ui.jsx';
import { Home, About, Contact, Faq, Policy } from './pages/site.jsx';
import { Repair, Confirmation, Track } from './pages/repair.jsx';
import { Shop, Product, Wishlist, Cart, Checkout, Order, MyOrders } from './pages/shop.jsx';
import { Account } from './pages/account.jsx';
import { Admin } from './pages/admin.jsx';

const NAV = [['/', 'Home'], ['/repair', 'Mobile Repair'], ['/accessories', 'Accessories'], ['/track', 'Track Repair'], ['/orders', 'My Orders'], ['/about', 'About Us'], ['/contact', 'Contact Us']];
const PAGES = { '/': Home, '/repair': Repair, '/accessories': Shop, '/track': Track, '/orders': MyOrders, '/about': About, '/contact': Contact, '/faq': Faq, '/wishlist': Wishlist, '/cart': Cart, '/checkout': Checkout, '/account': Account };

export const Logo = () => {
  const { business } = useApp().site;
  return <Link to="/" className="logo">{business.logo ? <img src={'/uploads/' + business.logo} alt="" /> : <span className="logoph">LOGO</span>}<span>{business.name}<small>{business.tagline}</small></span></Link>;
};

function Header({ path }) {
  const { site, count } = useApp();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return <header className="nav"><div className="wrap">
    <Logo />
    <nav className={open ? 'open' : ''} aria-label="Main">{NAV.map(([to, label]) => <Link key={to} to={to} className={path === to ? 'on' : ''}>{label}</Link>)}</nav>
    <div className="navicons">
      <Link to="/wishlist" aria-label="Wishlist"><Icon name="heart" /></Link>
      <Link to="/cart" aria-label={`Cart, ${count} items`} className="carticon"><Icon name="cart" />{count > 0 && <b>{count}</b>}</Link>
      <Link to="/account" aria-label={site.user ? 'My account' : 'Sign in'}><Icon name="user" /></Link>
      <button className="burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
    </div>
  </div></header>;
}

function Footer() {
  const { business: b } = useApp().site;
  return <footer><div className="wrap cols">
    <div><Logo /><p>{b.address}</p><p>{b.phone}<br />{b.email}</p></div>
    <div><h4>Services</h4><Link to="/repair">Mobile Repair</Link><Link to="/accessories">Accessories</Link><Link to="/track">Track Repair</Link><Link to="/orders">My Orders</Link></div>
    <div><h4>Company</h4><Link to="/about">About Us</Link><Link to="/contact">Contact Us</Link><Link to="/faq">FAQ</Link></div>
    <div><h4>Policies</h4><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms & Conditions</Link><Link to="/refund">Refund & Cancellation</Link><Link to="/shipping">Shipping & Delivery</Link></div>
  </div><p className="copy">© {new Date().getFullYear()} {b.name}</p></footer>;
}

function App() {
  const [path, setPath] = useState(location.pathname);
  const [site, setSite] = useState(), [error, setError] = useState('');
  const [cart, setCart] = useState(), [wish, setWish] = useState([]), [toast, setToast] = useState(null);
  const say = (text, bad) => { setToast({ text, bad }); setTimeout(() => setToast(null), 3500); };
  const reload = async () => {
    const [s, c, w] = await Promise.all([api('/api/site'), api('/api/cart'), api('/api/wishlist')]);
    setSite(s); setCart(c); setWish(w.map(p => p.id));
    document.title = `${s.business.name} | ${s.business.tagline}`;
  };
  useEffect(() => {
    const pop = () => setPath(location.pathname);
    addEventListener('popstate', pop);
    reload().catch(e => setError(e.message));
    return () => removeEventListener('popstate', pop);
  }, []);

  if (error) return <div className="boot"><p>{error}</p><button className="btn" onClick={() => location.reload()}>Retry</button></div>;
  if (!site) return <Spinner />;

  const add = async (id, qty = 1, buy = false) => {
    try { setCart(await api('/api/cart', { product_id: id, qty, add: true })); buy ? go('/checkout') : say('Added to cart'); }
    catch (e) { say(e.message, true); }
  };
  const toggleWish = async id => { try { setWish((await api('/api/wishlist', { product_id: id })).map(p => p.id)); } catch (e) { say(e.message, true); } };
  const ctx = { site, reload, cart, setCart, add, wish, toggleWish, say, path, count: cart?.items.reduce((s, i) => s + i.qty, 0) || 0 };

  const [, first, second] = path.split('/');
  let page;
  if (first === 'admin') return <Ctx.Provider value={ctx}><Admin />{toast && <div className={'toast' + (toast.bad ? ' bad' : '')}>{toast.text}</div>}</Ctx.Provider>;
  if (first === 'product') page = <Product key={second} id={second} />;
  else if (first === 'order') page = <Order key={second} code={second} />;
  else if (first === 'booking') page = <Confirmation key={second} code={second} />;
  else if (['privacy', 'terms', 'refund', 'shipping'].includes(first)) page = <Policy key={first} id={first} />;
  else { const P = PAGES[path]; page = P ? <P key={path} /> : <div className="wrap section center"><h1>Page not found</h1><Link className="btn" to="/">Go home</Link></div>; }

  return <Ctx.Provider value={ctx}>
    <Header path={path} />
    <main key={path} className="page">{page}</main>
    <Footer />
    {toast && <div className={'toast' + (toast.bad ? ' bad' : '')} role="status">{toast.text}</div>}
  </Ctx.Provider>;
}

createRoot(document.getElementById('root')).render(<App />);
