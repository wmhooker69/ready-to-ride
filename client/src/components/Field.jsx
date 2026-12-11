// A label with its input, an optional hint, and that field's error.
export default function Field({ label, error, hint, children }) {
  return (
    <label>
      {label}
      {children}
      {error ? (
        <span className="error field-error" role="alert">{error}</span>
      ) : (
        hint && <span className="muted">{hint}</span>
      )}
    </label>
  );
}
