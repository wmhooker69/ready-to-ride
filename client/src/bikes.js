// Bike rules and helpers shared by the bike screens. The rules match the
// server (server/models/Bike.js and server/routes/bikes.js) so the form can
// catch mistakes before sending. The server still checks everything.

// Server value -> what the rider sees.
export const BIKE_TYPES = [
  { value: 'motorcycle', label: 'Motorcycle' },
  { value: 'spyder', label: 'Can-Am Spyder' },
  { value: 'slingshot', label: 'Polaris Slingshot' },
  { value: 'trike', label: 'Trike' },
];
const TYPE_LABELS = Object.fromEntries(BIKE_TYPES.map((t) => [t.value, t.label]));
export const typeLabel = (value) => TYPE_LABELS[value] ?? value;

export const TEXT_MAX = 50;
export const MIN_YEAR = 1900;
export const maxYear = () => new Date().getFullYear() + 1;
export const ODOMETER_MAX = 1_000_000;
// 17 letters and digits, never I, O or Q.
export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

// What a bike is called in lists and headings: its nickname, or
// "2021 Can-Am Spyder RT".
export const bikeTitle = (bike) => bike.nickname || `${bike.year} ${bike.make} ${bike.model}`;

export const formatMiles = (miles) => `${Number(miles ?? 0).toLocaleString('en-US')} mi`;

// Everything in a form is text; this is a blank form.
export const EMPTY_FORM = { type: '', make: '', model: '', year: '', nickname: '', vin: '', odometer: '' };

// A bike from the API, as form text.
export function toFormValues(bike) {
  return {
    type: bike.type ?? '',
    make: bike.make ?? '',
    model: bike.model ?? '',
    year: bike.year == null ? '' : String(bike.year),
    nickname: bike.nickname ?? '',
    vin: bike.vin ?? '',
    odometer: bike.odometer == null ? '' : String(bike.odometer),
  };
}

const isWholeNumberText = (text) => /^\d+$/.test(text.trim());

// Returns { field: message } for every problem; an empty object means valid.
export function validateBike(values) {
  const errors = {};

  if (!TYPE_LABELS[values.type]) errors.type = 'Choose what kind of vehicle it is';

  for (const [field, label] of [['make', 'Make'], ['model', 'Model']]) {
    const text = values[field].trim();
    if (text === '') errors[field] = `${label} is required`;
    else if (text.length > TEXT_MAX) errors[field] = `${label} must be ${TEXT_MAX} characters or fewer`;
  }

  const year = values.year.trim();
  if (year === '') errors.year = 'Year is required';
  else if (!isWholeNumberText(year)) errors.year = 'Year must be a whole number, for example 2021';
  else if (Number(year) < MIN_YEAR || Number(year) > maxYear()) {
    errors.year = `Year must be between ${MIN_YEAR} and ${maxYear()}`;
  }

  if (values.nickname.trim().length > TEXT_MAX) {
    errors.nickname = `Nickname must be ${TEXT_MAX} characters or fewer`;
  }

  const vin = values.vin.trim().toUpperCase();
  if (vin !== '' && !VIN_PATTERN.test(vin)) {
    errors.vin = vin.length === 17
      ? 'VIN cannot contain the letters I, O or Q'
      : `VIN must be 17 characters (yours has ${vin.length}). Leave it blank for bikes made before 1981.`;
  }

  const odometer = values.odometer.trim().replaceAll(',', '');
  if (odometer !== '') {
    if (!isWholeNumberText(odometer)) errors.odometer = 'Odometer must be a whole number of miles, 0 or more';
    else if (Number(odometer) > ODOMETER_MAX) {
      errors.odometer = `Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less`;
    }
  }

  return errors;
}

// Form text -> the JSON body for POST/PUT /api/bikes. Numbers are sent as
// real numbers (the server refuses "2021" in quotes). A blank odometer is
// left out: new bikes start at 0, edited bikes keep their reading.
export function toRequestBody(values) {
  const body = {
    type: values.type,
    make: values.make.trim(),
    model: values.model.trim(),
    year: Number(values.year.trim()),
    nickname: values.nickname.trim(),
    vin: values.vin.trim().toUpperCase(),
  };
  const odometer = values.odometer.trim().replaceAll(',', '');
  if (odometer !== '') body.odometer = Number(odometer);
  return body;
}
