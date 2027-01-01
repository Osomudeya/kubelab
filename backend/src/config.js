/**
 * Decides whether this process may touch a Kubernetes cluster.
 *
 * Safe by default: outside a cluster we run the in-memory mock, even if a
 * kubeconfig is present. Otherwise "docker compose up" could drain a node in
 * whatever cluster the developer's current context points at.
 */
const fs = require('fs');

const TOKEN_PATH = '/var/run/secrets/kubernetes.io/serviceaccount/token';

function isMockMode(env = process.env, tokenExists = () => fs.existsSync(TOKEN_PATH)) {
  if (env.KUBELAB_MODE === 'mock') return true;
  if (tokenExists()) return false;
  // Local development against a real cluster needs an explicit opt-in.
  return env.KUBELAB_ALLOW_KUBECONFIG !== 'true';
}

module.exports = { isMockMode, NAMESPACE: 'kubelab', BACKEND_LABEL_SELECTOR: 'app=backend' };
