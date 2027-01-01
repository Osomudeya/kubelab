const http = require('http');
const { once } = require('events');

/** Start an Express app (or request handler) on a free port. */
async function listen(handler) {
  const server = http.createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, port: server.address().port, close: () => { server.closeAllConnections(); server.close(); } };
}

const post = (url, body = {}, headers = { 'X-KubeLab-Request': '1' }) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

/**
 * A fake Kubernetes API server. It enforces the rule that matters here: a PATCH
 * without a patch content type is refused with 415, exactly as the real one does.
 */
async function fakeKubeApi(handlers = {}) {
  const calls = [];
  const srv = await listen((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const type = req.headers['content-type'] || '';
      calls.push({ method: req.method, path: url.pathname, query: url.searchParams, type, body: raw && JSON.parse(raw) });
      const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.method === 'PATCH' && !/^application\/(.*patch\+json|apply-patch\+yaml)/.test(type)) {
        return send(415, { kind: 'Status', code: 415, message: `the body of the request was in an unknown format - ${type}` });
      }
      const out = handlers[`${req.method} ${url.pathname}`];
      if (!out) return send(404, { kind: 'Status', code: 404, message: 'not found' });
      const [code, body] = typeof out === 'function' ? out(calls) : out;
      send(code, body);
    });
  });
  const k8s = require('@kubernetes/client-node');
  const kc = new k8s.KubeConfig();
  kc.loadFromClusterAndUser({ name: 'fake', server: srv.url }, { name: 'test' });
  return { ...srv, calls, core: kc.makeApiClient(k8s.CoreV1Api), apps: kc.makeApiClient(k8s.AppsV1Api) };
}

const pod = (name, { node = 'worker-1', owner = 'ReplicaSet', ip = '127.0.0.1', ready = true, ...rest } = {}) => ({
  metadata: { name, namespace: 'kubelab', ownerReferences: [{ kind: owner }], labels: {}, ...rest.metadata },
  spec: { nodeName: node, containers: [{ name: 'c', image: 'i' }] },
  status: { phase: 'Running', podIP: ip, conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }], containerStatuses: [], ...rest.status },
});

module.exports = { listen, post, fakeKubeApi, pod };
