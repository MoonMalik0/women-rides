// Send a message to her trusted contacts from HER OWN phone (WhatsApp or SMS).
// The app never sends SMS itself: no SMS costs, and contacts see a message from someone they know.
import { MessageCircle, MessageSquareText, Share2 } from 'lucide-react';
import { apiBase } from './api.js';

const digits = (p) => String(p ?? '').replace(/\D/g, '');
export const whatsappLink = (phone, text) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone, text) => `sms:+${digits(phone)}?body=${encodeURIComponent(text)}`;
/** Full link for a "/track/..." path (the app itself runs from a local address). */
export const fullLink = (path) => (path ? `${apiBase() || location.origin}${path}` : '');

function open(url) {
  // Inside the Android app, links to other apps (WhatsApp, SMS) open outside it.
  if (url.startsWith('http')) window.open(url, '_blank');
  else window.location.href = url;
}

/** One row per contact: WhatsApp and SMS buttons. `onSent(name)` after she taps one. */
export function SendToContacts({ contacts, text, onSent, tone = 'brand' }) {
  if (!contacts?.length) {
    return navigator.share
      ? <button className="btn" onClick={() => navigator.share({ text }).catch(() => {})}><Share2 size={18} /> Send to someone</button>
      : null;
  }
  return (
    <div className="list">
      {contacts.map((c) => (
        <div key={c.name} className="list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="grow"><b>{c.name}</b></span>
          <button className={tone === 'danger' ? 'btn sm danger' : 'btn sm ok'} onClick={() => { open(whatsappLink(c.phone, text)); onSent?.(c.name); }}><MessageCircle size={16} /> WhatsApp</button>
          <button className="btn sm quiet" onClick={() => { open(smsLink(c.phone, text)); onSent?.(c.name); }}><MessageSquareText size={16} /> SMS</button>
        </div>
      ))}
      {navigator.share && <button className="link-btn" onClick={() => navigator.share({ text }).catch(() => {})}><Share2 size={14} /> Another app…</button>}
    </div>
  );
}
