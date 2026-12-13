import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle, formatMiles, typeLabel } from '../bikes.js';
import { formatCost, formatDate } from '../vehicles.js';
import AppNav from '../components/AppNav.jsx';
import { downloadHistoryCsv } from '../history.js';
import { PhotoThumb } from '../components/WorkOrderPhoto.jsx';

/**
 * /bikes/:id/history: a bike's full service history, ready to hand to a
 * buyer. GET /api/bikes/:id and GET /api/bikes/:id/services.
 *
 * "Print or save as PDF" uses the browser's print dialog (the menu, buttons
 * and links are hidden when printing). "Download CSV" saves the same records
 * as a spreadsheet file. Both work from the data already on screen.
 */
export default function ServiceHistory() {
  const { id } = useParams();
  // One of: loading | notFound | error (message) | success (bike, records)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api(`/api/bikes/${id}`, { signal: controller.signal }),
      api(`/api/bikes/${id}/services`, { signal: controller.signal }),
    ])
      .then(([bike, records]) => setState({ status: 'success', bike, records: Array.isArray(records) ? records : [] }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        // 404: no such bike, or it's someone else's. 400: not a real id.
        if (err.status === 404 || err.status === 400) return setState({ status: 'notFound' });
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [id, attempt]);

  const title = state.status === 'success' ? bikeTitle(state.bike) : 'Service history';

  return (
    <main className="card wide service-history-page">
      <header className="row no-print">
        <h1>Service history</h1>
        <AppNav />
      </header>

      {state.status === 'loading' && <p aria-busy="true">Loading the service history…</p>}

      {state.status === 'notFound' && (
        <div role="alert">
          <p className="error">Bike not found.</p>
          <p><Link to="/bikes">Back to my garage</Link></p>
        </div>
      )}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load the service history. {state.message}</p>
          <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'success' && (
        <HistorySheet bike={state.bike} records={state.records} title={title} />
      )}
    </main>
  );
}

function HistorySheet({ bike, records, title }) {
  // Oldest first reads like a logbook; the API sends newest first.
  const rows = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer);
  const total = rows.reduce((sum, r) => sum + Number(r.cost || 0), 0);
  // Today's date, read once when the sheet first shows.
  const [printedOn] = useState(() => formatDate(new Date().toISOString().slice(0, 10)));

  return (
    <section aria-label={`Service history for ${title}`}>
      <div className="history-head">
        <h2>{title}</h2>
        <p className="muted">
          {bike.nickname && <>{`${bike.year} ${bike.make} ${bike.model}`} · </>}
          {typeLabel(bike.type)} · {formatMiles(bike.odometer)} on the odometer
        </p>
        {bike.vin && <p className="muted mono">VIN {bike.vin}</p>}
        <p className="muted">From RideReady, {printedOn}</p>
      </div>

      {rows.length === 0 ? (
        <div className="empty-state">
          <p>No services logged for this bike yet.</p>
          <p className="no-print">
            <Link to={`/maintenance?bike=${bike._id}`}>Log a service</Link> to start its history.
          </p>
        </div>
      ) : (
        <>
          <p>
            <strong>{rows.length === 1 ? '1 service' : `${rows.length} services`}</strong>
            {' '}from {formatDate(rows[0].date)} to {formatDate(rows[rows.length - 1].date)}
            {total > 0 && <> · {formatCost(total)} spent</>}
          </p>

          <div className="card-actions no-print">
            <button type="button" onClick={() => window.print()}>Print or save as PDF</button>
            <button type="button" className="secondary" onClick={() => downloadHistoryCsv(bike, rows)}>Download CSV</button>
            <Link to="/bikes" className="quiet">Back to my garage</Link>
          </div>

          <div className="table-scroll">
            <table className="history-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Odometer</th>
                  <th scope="col">Work done</th>
                  <th scope="col">Shop</th>
                  <th scope="col">Cost</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Work order</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td><time dateTime={r.date}>{formatDate(r.date)}</time></td>
                    <td>{formatMiles(r.odometer)}</td>
                    <td>{r.services.join(', ')}</td>
                    <td>{r.shop || 'Owner'}</td>
                    <td>{r.cost == null ? '' : formatCost(r.cost)}</td>
                    <td>{r.notes}</td>
                    <td>{r.photo ? <PhotoThumb bike={bike} record={r} size="small" alt={`Work order, ${formatDate(r.date)}`} /> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
