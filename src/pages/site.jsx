// Home, About, Contact, FAQ and policy pages.
import { useState } from 'react';
import { api, useApp, useLoad, useForm, useAction, Link, Icon, Field, Err, Reveal, Head, PageHero, rs } from '../ui.jsx';

export const STEPS = [
  ['calendar', 'Book Your Repair', 'Book a repair through the website in a few minutes.'],
  ['truck', 'Doorstep Pickup', 'Our delivery executive collects the mobile from your home.'],
  ['wrench', 'Professional Repair', 'Our technicians inspect and repair the device.'],
  ['home', 'Home Delivery', 'After successful repair, your mobile is delivered safely to your doorstep.'],
];
export const Process = () => <ol className="steps">{STEPS.map(([icon, title, text], i) => <li key={title}><Reveal><div className="stepicon"><Icon name={icon} size={30} /></div><small>STEP {i + 1}</small><h3>{title}</h3><p>{text}</p></Reveal></li>)}</ol>;

const Phone = () => <div className="phonewrap" aria-hidden="true">
  <div className="orb" />
  <div className="phone"><i className="notch" />
    <div className="screen">
      <span className="eyebrow">Repair status</span><b>How you'll track it</b>
      {['Device Picked Up', 'Device Inspection', 'Repair in Progress', 'Out for Delivery'].map((s, i) => <p key={s} className={i < 2 ? 'done' : i === 2 ? 'now' : ''}><i />{s}</p>)}
    </div>
  </div>
  <div className="chip c1"><Icon name="truck" /> Doorstep pickup</div>
  <div className="chip c2"><Icon name="shield" /> Estimate before repair</div>
</div>;

export const FaqList = ({ items }) => <div className="faqs">{items.map(f => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>;

function ContactInfo() {
  const { business: b } = useApp().site;
  const socials = ['instagram', 'facebook', 'youtube'].filter(k => b[k]);
  return <div className="contactgrid">
    <div className="card"><h3>Visit or call us</h3>
      <dl><dt>Shop Address</dt><dd>{b.address}</dd><dt>Phone</dt><dd><a href={'tel:' + b.phone?.replace(/\s/g, '')}>{b.phone}</a></dd>
        <dt>WhatsApp</dt><dd><a href={'https://wa.me/' + b.whatsapp?.replace(/\D/g, '')} target="_blank" rel="noreferrer">Chat with us</a></dd>
        <dt>Email</dt><dd><a href={'mailto:' + b.email}>{b.email}</a></dd><dt>Business Hours</dt><dd className="pre">{b.hours}</dd>
        {socials.length > 0 && <><dt>Follow</dt><dd className="row">{socials.map(k => <a key={k} href={b[k]} target="_blank" rel="noreferrer">{k}</a>)}</dd></>}</dl>
    </div>
    <iframe title="Shop location on Google Maps" loading="lazy" className="map" src={`https://maps.google.com/maps?q=${encodeURIComponent(b.mapQuery || b.address)}&output=embed`} />
  </div>;
}

export function Home() {
  const { site } = useApp();
  const options = useLoad('/api/repair/options').data;
  const cats = useLoad('/api/shop/categories').data;
  const c = site.repairCharges;
  return <>
    <section className="hero"><div className="wrap">
      <div>
        <span className="eyebrow">Doorstep pickup · Home delivery</span>
        <h1>Your Mobile Deserves the <em>Best Care.</em></h1>
        <p>Expert Mobile Repairing, Genuine Accessories & Convenient Doorstep Service.</p>
        <div className="row"><Link to="/repair" className="btn">BOOK A REPAIR</Link><Link to="/accessories" className="btn ghost">SHOP ACCESSORIES</Link></div>
      </div>
      <Phone />
    </div></section>

    <section className="section wrap"><Head eyebrow="Repair" title="Our Repairing Services">Pick the problem, we handle the rest.</Head>
      <div className="grid four">{options?.categories.map(s => <Reveal key={s.name}><Link to={'/repair?category=' + encodeURIComponent(s.name)} className="card service"><Icon name={s.icon} size={30} /><h3>{s.name}</h3><p>{s.description}</p></Link></Reveal>)}</div>
    </section>

    <section className="section wrap"><Head eyebrow="Store" title="Shop by Accessories Categories" />
      <div className="chips">{cats?.map(k => <Link key={k.id} to={'/accessories?category=' + encodeURIComponent(k.name)} className="catchip">{k.name}</Link>)}</div>
    </section>

    <section className="dark section"><div className="wrap">
      <Head eyebrow="Your Mobile. Our Responsibility." title="How Doorstep Repair Works">Get Your Mobile Repaired Without Leaving Home!</Head>
      <Process />
      <p className="center">Pickup & delivery from {rs(c.combined ?? c.pickup + c.delivery)}{c.freePickupAbove ? `. Free pickup on repairs from ${rs(c.freePickupAbove)}` : ''}.</p>
      <p className="center"><Link to="/repair" className="btn">BOOK A REPAIR</Link></p>
    </div></section>

    <section className="section wrap"><Head eyebrow="Our promise" title="Why Choose Us?" />
      <div className="grid four">{[['home', 'No shop visit', 'We pick up and deliver at your address.'], ['tag', 'Clear pricing', 'See estimates and pickup charges before you confirm.'], ['shield', 'You decide', 'The repair starts after you approve the estimate.'], ['search', 'Live tracking', 'Follow every stage with your Booking ID.']].map(([i, t, p]) =>
        <Reveal key={t}><div className="card"><Icon name={i} size={28} /><h3>{t}</h3><p>{p}</p></div></Reveal>)}</div>
    </section>

    <section className="section wrap"><Head eyebrow="Reviews" title="Customer Testimonials" />
      {site.reviews.length ? <div className="grid three">{site.reviews.map((r, i) => <div className="card" key={i}><div className="stars" aria-label={r.rating + ' out of 5'}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</div><p>“{r.text}”</p><b>{r.name}</b></div>)}</div>
        : <p className="empty">Reviews from customers will appear here after their repairs are delivered.</p>}
    </section>

    <section className="section wrap narrow"><Head eyebrow="Help" title="Frequently Asked Questions" /><FaqList items={site.faqs} /></section>
    <section className="section wrap"><Head eyebrow="Contact" title="Contact Information" /><ContactInfo /></section>
  </>;
}

export function About() {
  const { site } = useApp();
  return <><PageHero title="About Us">Your Mobile. Our Responsibility.</PageHero>
    <section className="section wrap narrow"><p className="pre lead">{site.business.about}</p></section>
    <section className="dark section"><div className="wrap"><Process /></div></section></>;
}

export function Contact() {
  const [f, bind, set] = useForm(), { busy, error, act } = useAction(), [sent, setSent] = useState(false);
  return <><PageHero title="Contact Us">We are happy to help.</PageHero>
    <section className="section wrap"><ContactInfo />
      <form className="card formgrid narrow" onSubmit={act(async () => { await api('/api/contact', f); set({}); setSent(true); })}>
        <h3 className="wide">Send us a message</h3>
        <Field label="Name" required {...bind('name')} /><Field label="Mobile Number" type="tel" required {...bind('phone')} />
        <Field label="Message" as="textarea" rows="4" wide required {...bind('message')} />
        <div className="wide"><Err>{error}</Err>{sent && <p className="ok">Message received. We will get back to you.</p>}<button className="btn" disabled={busy}>Send message</button></div>
      </form>
    </section></>;
}

export function Faq() {
  const { site } = useApp();
  return <><PageHero title="Frequently Asked Questions" /><section className="section wrap narrow"><FaqList items={site.faqs} /></section></>;
}

const TITLES = { privacy: 'Privacy Policy', terms: 'Terms & Conditions', refund: 'Refund & Cancellation Policy', shipping: 'Shipping & Delivery Policy' };
export function Policy({ id }) {
  const { site } = useApp();
  return <><PageHero title={TITLES[id]} /><section className="section wrap narrow"><p className="pre">{site.pages[id]}</p></section></>;
}
