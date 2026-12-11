import { statusLabel } from '../schedule.js';

// "Overdue" / "Due soon" / "OK" etc., coloured by how pressing it is.
export default function StatusBadge({ status, kind }) {
  return <span className={`badge badge-${status}`}>{statusLabel(status, kind)}</span>;
}
