// Maintenance tasks and documents on the client: form rules (matching the
// server's routes/maintenanceTasks.js and routes/documents.js) and the words
// for when something is due.
import { todayLocal } from './serviceRecords.js';
import { formatDate } from './vehicles.js';

export const INTERVAL_MILES_MAX = 100_000;
export const ODOMETER_MAX = 1_000_000;

export const DOCUMENT_KINDS = [
  { value: 'registration', label: 'Registration' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'inspection', label: 'Inspection' },
  { value: 'license', label: 'Riding license' },
  { value: 'warranty', label: 'Warranty' },
  { value: 'other', label: 'Other' },
];
export const kindLabel = (value) => DOCUMENT_KINDS.find((k) => k.value === value)?.label ?? value;

const miles = (n) => `${Number(n).toLocaleString('en-US')} mi`;
const days = (n) => (n === 1 ? '1 day' : `${n} days`);
const digits = (text) => String(text ?? '').trim().replaceAll(',', '');
const isWhole = (text) => /^\d+$/.test(text);

// ---- Status --------------------------------------------------------------------

// The badge text for a status. Tasks are "overdue", documents "expired".
export function statusLabel(status, kind) {
  if (status === 'expired') return kind === 'task' ? 'Overdue' : 'Expired';
  if (status === 'urgent') return kind === 'task' ? 'Due this week' : 'Expires this week';
  if (status === 'soon') return kind === 'task' ? 'Due soon' : 'Expires soon';
  return 'OK';
}

// "Overdue by 700 mi", "Due Mar 3, 2027 or at 17,300 mi, whichever comes first", ...
export function describeTaskDue(due) {
  if (due.milesLeft <= 0) return `Overdue by ${miles(-due.milesLeft)} (was due at ${miles(due.dueOdometer)})`;
  if (due.daysLeft < 0) return `Overdue since ${formatDate(due.dueDate)}`;
  if (due.daysLeft === 0) return `Due today, or at ${miles(due.dueOdometer)}`;
  return `Due ${formatDate(due.dueDate)} (in ${days(due.daysLeft)}) or at ${miles(due.dueOdometer)} (${miles(due.milesLeft)} to go), whichever comes first`;
}

export function describeDocumentDue(due) {
  if (due.daysLeft < 0) return `Expired ${formatDate(due.dueDate)}`;
  if (due.daysLeft === 0) return 'Expires today';
  return `Expires ${formatDate(due.dueDate)} (in ${days(due.daysLeft)})`;
}

// ---- Task form -----------------------------------------------------------------

export const blankTask = (bike) => ({
  title: '',
  intervalMiles: '',
  intervalMonths: '',
  lastDoneOdometer: bike?.odometer ? String(bike.odometer) : '',
  lastDoneDate: todayLocal(),
});

export const taskFormValues = (task) => ({
  title: task.title,
  intervalMiles: String(task.intervalMiles),
  intervalMonths: String(task.intervalMonths),
  lastDoneOdometer: String(task.lastDoneOdometer),
  lastDoneDate: task.lastDoneDate,
});

export function validateTask(values, now = new Date()) {
  const errors = {};
  const title = values.title.trim();
  if (title === '') errors.title = 'Say what the job is, e.g. Oil change';
  else if (title.length > 100) errors.title = 'Title must be 100 characters or fewer';

  const im = digits(values.intervalMiles);
  if (im === '') errors.intervalMiles = 'Enter how many miles between services';
  else if (!isWhole(im) || Number(im) < 1 || Number(im) > INTERVAL_MILES_MAX) {
    errors.intervalMiles = `Use a whole number from 1 to ${INTERVAL_MILES_MAX.toLocaleString('en-US')}`;
  }

  const mo = digits(values.intervalMonths);
  if (mo === '') errors.intervalMonths = 'Enter how many months between services';
  else if (!isWhole(mo) || Number(mo) < 1 || Number(mo) > 120) errors.intervalMonths = 'Use a whole number from 1 to 120';

  const odo = digits(values.lastDoneOdometer);
  if (odo === '') errors.lastDoneOdometer = 'Enter the odometer when it was last done';
  else if (!isWhole(odo) || Number(odo) > ODOMETER_MAX) errors.lastDoneOdometer = 'Use a whole number of miles';

  if (values.lastDoneDate === '') errors.lastDoneDate = 'Enter when it was last done';
  else if (values.lastDoneDate > todayLocal(now)) errors.lastDoneDate = 'Date cannot be in the future';
  return errors;
}

export const toTaskBody = (values) => ({
  title: values.title.trim(),
  intervalMiles: Number(digits(values.intervalMiles)),
  intervalMonths: Number(digits(values.intervalMonths)),
  lastDoneOdometer: Number(digits(values.lastDoneOdometer)),
  lastDoneDate: values.lastDoneDate,
});

// ---- Document form -------------------------------------------------------------

export const blankDocument = () => ({ kind: '', title: '', bike: '', expiresOn: '' });

export const documentFormValues = (doc) => ({
  kind: doc.kind,
  title: doc.title,
  bike: doc.bike ?? '',
  expiresOn: doc.expiresOn,
});

export function validateDocument(values) {
  const errors = {};
  if (!DOCUMENT_KINDS.some((k) => k.value === values.kind)) errors.kind = 'Choose what kind of document it is';
  const title = values.title.trim();
  if (title === '') errors.title = 'Give it a name, e.g. Insurance';
  else if (title.length > 100) errors.title = 'Name must be 100 characters or fewer';
  if (values.expiresOn === '') errors.expiresOn = 'Enter the date it expires';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(values.expiresOn)) errors.expiresOn = 'Enter a real date';
  return errors;
}

export const toDocumentBody = (values) => ({
  kind: values.kind,
  title: values.title.trim(),
  expiresOn: values.expiresOn,
  bike: values.bike || null,
});
