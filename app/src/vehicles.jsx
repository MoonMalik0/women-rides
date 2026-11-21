// Vehicle types (bicycle, scooty, bike, car, premium car): 3D icons and plain-language helpers.
// The icons are WebP images in app/public/vehicles/ (made with Gemini, background removed).
import { VEHICLES } from '@core/offers.js';

export const VEHICLE_LIST = Object.values(VEHICLES);
export const vehicleOf = (type) => VEHICLES[type] ?? VEHICLES.car;
export const vehicleLabel = (type) => vehicleOf(type).label;
/** "a car", "an ..." for sentences. */
export const aVehicle = (type) => `a ${vehicleLabel(type).toLowerCase()}`;
export const iconUrl = (type) => `${import.meta.env.BASE_URL}vehicles/${vehicleOf(type).id}.webp`;

/** What the driving licence must cover, for the application and the staff checklist. */
export function licenceText(type) {
  const l = vehicleOf(type).licence;
  return l === 'motorcycle' ? 'Motorcycle licence' : l === 'car' ? 'Car licence (LTV)' : null;
}

/** Example make and model for the application form. */
export const exampleModel = (type) => ({
  bicycle: 'e.g. Sohrab city bicycle', scooty: 'e.g. United Scooty 100', bike: 'e.g. Honda CD 70', car: 'e.g. Suzuki Cultus', premium: 'e.g. Toyota Corolla Altis 2022',
}[vehicleOf(type).id]);

/** "2 cars · 1 scooty" from a list of { vehicleType }. */
export function countByType(list) {
  return VEHICLE_LIST.map((v) => {
    const n = list.filter((x) => (x.vehicleType ?? 'car') === v.id).length;
    if (!n) return null;
    const word = v.label.toLowerCase();
    return `${n} ${n === 1 ? word : word.endsWith('y') && !/[aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
  }).filter(Boolean).join(' · ');
}

/** The 3D vehicle picture. Decorative by default (the label is always next to it). */
export function VehicleIcon({ type, size = 44, alt = '', className = '', style }) {
  return (
    <img src={iconUrl(type)} width={size} height={size} alt={alt} aria-hidden={alt ? undefined : true} draggable={false}
      className={`v3d ${className}`} style={style} loading="lazy" decoding="async" />
  );
}
