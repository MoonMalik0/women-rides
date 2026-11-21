// Take a photo with the phone camera, shrink it on the phone (~150 KB), and send it.
// Used for the CNIC, the selfie and Captains' documents. Staff see these photos in the
// safety console, and they are deleted as soon as staff decide.
import { useRef, useState } from 'react';
import { Camera, Check, Loader2 } from 'lucide-react';
import { api } from './api.js';
import { cx } from './lib.js';

async function shrink(file, maxSide = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not read that photo. Please take it again.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.75, 0.6, 0.45]) {
      const data = canvas.toDataURL('image/jpeg', q);
      if (data.length < 850_000) return data;
    }
    throw new Error('That photo is too large. Please take it again.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One photo slot. `selfie` uses the front camera. */
export function PhotoTile({ kind, label, sub, icon: Icon, done, selfie = false, onDone, onError }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  async function picked(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const image = await shrink(file);
      await api(`uploads/${kind}`, { image });
      setPreview(image);
      onDone?.(kind);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className={cx('doc-tile', done && 'done')} onClick={() => input.current?.click()} disabled={busy}>
      {preview
        ? <img src={preview} alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover', flex: '0 0 44px' }} />
        : <span className={cx('icon-bubble', done && 'ok')}>{busy ? <Loader2 size={20} className="spin" /> : done ? <Check size={20} /> : <Icon size={20} />}</span>}
      <span className="grow" style={{ textAlign: 'left' }}><b>{label}</b><br /><span className="small muted">{busy ? 'Sending…' : done ? 'Photo added · tap to take again' : sub}</span></span>
      {!done && !busy && <Camera size={18} style={{ opacity: 0.6 }} />}
      <input ref={input} type="file" accept="image/*" capture={selfie ? 'user' : 'environment'} hidden onChange={picked} />
    </button>
  );
}
