import { logoFor } from '../logos.js';

// The maker's logo on the right of a bike card, only for the make the rider
// entered (see logos.js). No logo file for that make: nothing is shown.
// Decorative: the card already names the make in words.
export default function MakeLogo({ make, model }) {
  const logo = logoFor(make, model);
  if (!logo) return null;
  return (
    <span className="make-logo" data-make={logo.name}>
      <img src={logo.src} alt="" loading="lazy" decoding="async" />
    </span>
  );
}
