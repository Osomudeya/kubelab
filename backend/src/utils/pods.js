/** Call a specific backend pod directly by IP, bypassing the Service. */
const http = require('http');
const { NAMESPACE, BACKEND_LABEL_SELECTOR } = require('../config');

async function listBackendPods(core) {
  const { body } = await core.listNamespacedPod(
    NAMESPACE, undefined, undefined, undefined, undefined, BACKEND_LABEL_SELECTOR
  );
  return body.items.filter((p) => !p.metadata.deletionTimestamp);
}

function postToPod(podIP, path, body = {}, { port = process.env.PORT || 3000, timeoutMs = 4000 } = {}) {
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: podIP, port, path, method: 'POST', timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'X-KubeLab-Request': '1',
        'X-KubeLab-Forwarded': '1', // the receiver acts on itself and never forwards again
      },
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(raw); } catch { /* non-JSON body: keep {} */ }
        resolve({ status: res.statusCode, data });
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timed out after ${timeoutMs}ms`)));
    req.on('error', reject);
    req.end(payload);
  });
}

module.exports = { listBackendPods, postToPod };
