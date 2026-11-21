// Phone notifications (pilot app on Android). Switched on only in builds made with the
// Firebase file (VITE_PUSH=1); otherwise these functions do nothing.
import { api } from './api.js';

const ENABLED = import.meta.env.VITE_PUSH === '1';
const isNativeApp = () => Boolean(window.Capacitor?.isNativePlatform?.());
export const pushAvailable = () => ENABLED && isNativeApp();

let tokenPromise = null;

/** Ask permission once and get this phone's notification token (null if not possible). */
export function deviceToken() {
  if (!pushAvailable()) return Promise.resolve(null);
  tokenPromise ??= (async () => {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return null;
    await PushNotifications.createChannel({ id: 'rides', name: 'Rides', description: 'Offers, arrivals and trip updates', importance: 4, visibility: 1 }).catch(() => {});
    await PushNotifications.createChannel({ id: 'alerts', name: 'Safety alerts', description: 'SOS and safety team alerts', importance: 5, visibility: 1, vibration: true }).catch(() => {});
    const token = await new Promise((resolve) => {
      const done = (v) => { resolve(v); };
      PushNotifications.addListener('registration', (t) => done(t.value));
      PushNotifications.addListener('registrationError', () => done(null));
      PushNotifications.register().catch(() => done(null));
      setTimeout(() => done(null), 15000);
    });
    return token;
  })().catch(() => null);
  return tokenPromise;
}

/** After sign-in: this phone gets this person's notifications. */
export async function registerForPush() {
  const token = await deviceToken();
  if (token) await api('push/register', { token }).catch(() => {});
  return Boolean(token);
}

/** Staff: this phone also rings for SOS and route alerts (needs the admin sign-in). */
export async function registerStaffPhone() {
  const token = await deviceToken();
  if (!token) throw new Error('Allow notifications for Nisa first.');
  return api('admin/push', { token });
}
