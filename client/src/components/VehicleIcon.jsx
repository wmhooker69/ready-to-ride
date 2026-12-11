// A small side-view drawing of the vehicle type, for the right side of a
// bike card: motorcycle, trike (two rear wheels), Can-Am Spyder (two front
// wheels, motorcycle-style seat and bars) or Slingshot (two front wheels,
// low open cockpit with roll hoops). On three-wheelers the far wheel is drawn
// faint, just behind the near one. Original drawings, not brand logos.
// Decorative: the card already says the type in words.

const Wheel = ({ x, far = false, r = 9 }) => (
  <g opacity={far ? 0.4 : 1}>
    <circle cx={x} cy={37} r={r} />
    <circle cx={x} cy={37} r={2.2} fill="currentColor" />
  </g>
);

// Front end shared by the motorcycle and the trike: fork, bars, headlight.
const FrontEnd = () => (
  <>
    <path d="M64 37 54 13" />
    <path d="M50 12h9" />
    <circle cx="58" cy="21" r="2.6" />
    <path d="M46 22l6-4" />
  </>
);

const DRAWINGS = {
  motorcycle: (
    <>
      <Wheel x={18} />
      <Wheel x={64} />
      <path d="M18 37l14-5" />
      <rect x="31" y="25" width="14" height="10" rx="2" />
      <path d="M34 23q6-6 14-3v3H34z" />
      <path d="M20 22h14" strokeWidth="3.5" />
      <path d="M8 31q3-9 14-9" />
      <FrontEnd />
    </>
  ),
  trike: (
    <>
      <Wheel x={25} far />
      <Wheel x={18} />
      <Wheel x={64} />
      <path d="M5 32q1-13 16-13h12v6H24" />
      <path d="M5 32h8" />
      <rect x="33" y="25" width="12" height="10" rx="2" />
      <path d="M35 23q6-6 13-3v3H35z" />
      <path d="M22 18h13" strokeWidth="3.5" />
      <FrontEnd />
    </>
  ),
  spyder: (
    <>
      <Wheel x={67} far />
      <Wheel x={61} />
      <Wheel x={17} />
      <path d="M17 37l13-6" />
      <path d="M8 29q4-10 16-10h8l6 4h14q10 0 18 9l2 5" />
      <path d="M28 31h24l6-6" />
      <path d="M24 16h12" strokeWidth="3.5" />
      <path d="M44 22l2-10M42 12h8" />
    </>
  ),
  slingshot: (
    <>
      <Wheel x={66} far r={8} />
      <Wheel x={60} r={8} />
      <Wheel x={16} r={8} />
      <path d="M6 31q1-7 12-8l18-1 6 0q16-2 30 5l3 6H69" />
      <path d="M25 29h27" />
      <path d="M28 22q1-11 8-11t7 11" />
      <path d="M47 21l6-8" />
    </>
  ),
};

export default function VehicleIcon({ type, className = 'vehicle-icon' }) {
  const drawing = DRAWINGS[type] ?? DRAWINGS.motorcycle;
  return (
    <svg className={className} viewBox="0 0 80 48" fill="none" stroke="currentColor" strokeWidth="2.4"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
         data-type={DRAWINGS[type] ? type : 'motorcycle'}>
      {drawing}
    </svg>
  );
}
