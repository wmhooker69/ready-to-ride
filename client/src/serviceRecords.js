// Rules for the "Log a service" form. They match the server
// (server/routes/serviceRecords.js) so mistakes are caught before sending;
// the server still checks everything.

export const SERVICES_MAX = 20;
export const SERVICE_NAME_MAX = 100;
export const ODOMETER_MAX = 1_000_000;
export const COST_MAX = 100_000;

// Today on the rider's own calendar, as YYYY-MM-DD (what <input type="date"> uses).
export function todayLocal(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const blankService = (bike) => ({
  chosen: [],
  other: '',
  date: todayLocal(),
  odometer: bike?.odometer ? String(bike.odometer) : '',
  cost: '',
  shop: '',
  notes: '',
});

// Every service picked: the ticked boxes plus "something else", if typed.
export function chosenServices(values) {
  const other = values.other.trim();
  return [...new Set([...values.chosen, ...(other ? [other] : [])])];
}

const isWhole = (text) => /^\d+$/.test(text);

// Returns { field: message } for every problem; empty means valid.
export function validateService(values, now = new Date()) {
  const errors = {};

  const services = chosenServices(values);
  if (services.length === 0) errors.services = 'Choose at least one service, or type one under "Something else"';
  else if (services.length > SERVICES_MAX) errors.services = `Choose ${SERVICES_MAX} services or fewer`;
  if (values.other.trim().length > SERVICE_NAME_MAX) errors.other = `Keep it to ${SERVICE_NAME_MAX} characters or fewer`;

  if (values.date === '') errors.date = 'Date is required';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) errors.date = 'Enter a real date';
  else if (values.date > todayLocal(now)) errors.date = 'Date cannot be in the future';

  const miles = values.odometer.trim().replaceAll(',', '');
  if (miles === '') errors.odometer = 'Odometer is required';
  else if (!isWhole(miles)) errors.odometer = 'Odometer must be a whole number of miles';
  else if (Number(miles) > ODOMETER_MAX) errors.odometer = `Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less`;

  const cost = values.cost.trim().replace(/^\$/, '').replaceAll(',', '');
  if (cost !== '' && (!/^\d+(\.\d{1,2})?$/.test(cost) || Number(cost) > COST_MAX)) {
    errors.cost = `Cost must be an amount in dollars, like 249.95 (up to ${COST_MAX.toLocaleString('en-US')})`;
  }

  if (values.shop.trim().length > 100) errors.shop = 'Shop must be 100 characters or fewer';
  if (values.notes.trim().length > 1000) errors.notes = 'Notes must be 1000 characters or fewer';
  return errors;
}

// Form text -> the JSON body for POST /api/bikes/:id/services.
export function toServiceBody(values) {
  const body = {
    services: chosenServices(values),
    date: values.date,
    odometer: Number(values.odometer.trim().replaceAll(',', '')),
    shop: values.shop.trim(),
    notes: values.notes.trim(),
  };
  const cost = values.cost.trim().replace(/^\$/, '').replaceAll(',', '');
  if (cost !== '') body.cost = Number(cost);
  return body;
}
