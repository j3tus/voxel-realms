/** True for loopback, home/office, link-local and Tailscale (CGNAT) addresses: the only callers that are told the server's LAN addresses. */
export function isPrivateIp(ip) {
  const a = String(ip || '').toLowerCase().replace(/^::ffff:/, '');
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/.test(a);
}
