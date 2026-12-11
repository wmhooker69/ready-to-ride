// The "reset your password" email: HTML and plain text.
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function buildResetEmail({ displayName, link, minutes }) {
  const subject = 'Reset your RideReady password';
  const greeting = `Hi ${displayName || 'there'},`;
  const ask = `Someone (hopefully you) asked to reset the password for your RideReady account. The link works once, for ${minutes} minutes.`;
  const ignore = "If you didn't ask, ignore this email: your password stays the same.";
  const text = [greeting, '', ask, '', `Reset your password: ${link}`, '', ignore].join('\n');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:24px 12px;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2328;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:10px;">
      <tr><td style="padding:24px;">
        <h1 style="margin:0 0 12px;font-size:22px;">${subject}</h1>
        <p style="margin:0 0 10px;font-size:15px;line-height:1.5;">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;">${escapeHtml(ask)}</p>
        <p style="margin:0 0 20px;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#2f6feb;color:#ffffff;font-weight:600;text-decoration:none;">Reset my password</a></p>
        <p style="margin:0 0 6px;font-size:13px;color:#6b7280;">Or copy this link into your browser:</p>
        <p style="margin:0 0 20px;font-size:13px;word-break:break-all;"><a href="${escapeHtml(link)}" style="color:#2f6feb;">${escapeHtml(link)}</a></p>
        <p style="margin:0;font-size:13px;color:#6b7280;">${escapeHtml(ignore)}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>
`;
  return { subject, html, text };
}
