// Test/load-tool helper: a WebSocket whose game traffic is the real binary wire format (shared/binproto.js), but which lets scripts keep
// writing and reading plain JSON objects. send(JSON text) -> binary frame; incoming binary message frames -> JSON text. State frames (0x03)
// pass through untouched. The game itself has no JSON path any more.
const WS = require('ws');
const { encodeClient, decodeServer } = require('../shared/binproto.js');
class BinWS extends WS {
  send(data, ...rest) { if (typeof data === 'string') { let o; try { o = JSON.parse(data); } catch { return super.send(data, ...rest); } return super.send(encodeClient(o), ...rest); } return super.send(data, ...rest); }
  emit(ev, ...a) { if (ev === 'message' && a[1] && a[0][0] !== 3) { const m = decodeServer(new Uint8Array(a[0])); if (m) return super.emit('message', Buffer.from(JSON.stringify(m)), false); } return super.emit(ev, ...a); }
}
module.exports = BinWS;
