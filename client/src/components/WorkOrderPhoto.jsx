import { useEffect, useRef, useState } from 'react';
import { isSessionExpired } from '../api.js';
import { loadPhotoUrl, removeServicePhoto, uploadServicePhoto } from '../photos.js';

/**
 * A service record's work order photo: the thumbnail (click for full size),
 * plus Add / Replace / Remove. On a phone, "Add work order photo" opens the
 * camera. onChange(updatedRecord) is called after an upload or removal.
 */
export default function WorkOrderPhoto({ bike, record, onChange }) {
  const [busy, setBusy] = useState(null); // null | 'upload' | 'remove'
  const [error, setError] = useState(null);
  const input = useRef(null);
  const label = `${record.services.join(', ')}`;

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so choosing the same file again still fires
    if (!file) return;
    setBusy('upload');
    setError(null);
    try {
      onChange(await uploadServicePhoto(bike._id, record._id, file));
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm('Remove the work order photo from this service?')) return;
    setBusy('remove');
    setError(null);
    try {
      onChange(await removeServicePhoto(bike._id, record._id));
    } catch (err) {
      if (isSessionExpired(err)) return;
      if (err.status === 404) return onChange({ ...record, photo: null }); // already gone
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="work-order-photo">
      {record.photo && <PhotoThumb bike={bike} record={record} alt={`Work order for ${label}`} />}

      <div className="card-actions">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/*" capture="environment"
               className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={upload} />
        <button type="button" className="quiet small" onClick={() => input.current?.click()} disabled={busy !== null}
                aria-busy={busy === 'upload'} aria-label={`${record.photo ? 'Replace' : 'Add'} work order photo for ${label}`}>
          {busy === 'upload' ? 'Uploading photo…' : record.photo ? 'Replace photo' : 'Add work order photo'}
        </button>
        {record.photo && (
          <button type="button" className="quiet danger small" onClick={remove} disabled={busy !== null}
                  aria-label={`Remove work order photo for ${label}`}>
            {busy === 'remove' ? 'Removing…' : 'Remove photo'}
          </button>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * The photo itself, fetched with the login token (it's private, so a plain
 * <img src> to the API wouldn't work). Shows its own loading and error
 * states. Click opens the full-size photo in a new tab.
 */
export function PhotoThumb({ bike, record, alt, size = 'normal' }) {
  const version = record.photo?.updatedAt; // a replaced photo reloads
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let url = null;
    loadPhotoUrl(bike._id, record._id, controller.signal)
      .then((u) => {
        url = u;
        setState({ status: 'success', url: u });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: 'error', message: err.message });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [bike._id, record._id, version, attempt]);

  if (state.status === 'loading') {
    return <p className={`photo-thumb ${size} muted`} aria-busy="true">Loading photo…</p>;
  }
  if (state.status === 'error') {
    return (
      <p className={`photo-thumb ${size} error`} role="alert">
        Couldn&apos;t load the photo. {state.message}{' '}
        <button type="button" className="quiet small" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>
          Try again
        </button>
      </p>
    );
  }
  return (
    <a className={`photo-thumb ${size}`} href={state.url} target="_blank" rel="noopener noreferrer"
       aria-label={`${alt} (opens full size)`}>
      <img src={state.url} alt={alt} loading="lazy" />
    </a>
  );
}
