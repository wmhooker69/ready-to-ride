// A bike's service history as a CSV file, for the Service history page
// (pages/ServiceHistory.jsx). rows: the bike's service records, oldest first.

// One field, quoted when it holds a comma, quote or line break. A leading
// = + - @ is prefixed with ' so spreadsheet apps don't run it as a formula.
function csvField(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function historyCsv(bike, rows) {
  const lines = [
    ['Bike', `${bike.year} ${bike.make} ${bike.model}`, bike.nickname || '', bike.vin ? `VIN ${bike.vin}` : ''],
    [],
    ['Date', 'Odometer (miles)', 'Work done', 'Shop', 'Cost (USD)', 'Notes', 'Work order photo'],
    ...rows.map((r) => [r.date, r.odometer, r.services.join('; '), r.shop || 'Owner', r.cost ?? '', r.notes || '', r.photo ? 'Yes (in RideReady)' : '']),
  ];
  return lines.map((line) => line.map(csvField).join(',')).join('\r\n');
}

export function downloadHistoryCsv(bike, rows) {
  const name = `${bike.year}-${bike.make}-${bike.model}-service-history`
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // The BOM makes Excel read the file as UTF-8.
  const blob = new Blob(['﻿', historyCsv(bike, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
