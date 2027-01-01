/** HTTP status of a @kubernetes/client-node error, wherever the client put it. */
const kubeStatus = (err) => err?.statusCode || err?.response?.statusCode || err?.body?.code;

/** The API server's own message is far more useful than "HTTP request failed". */
const kubeMessage = (err) => err?.body?.message || err?.message || 'Unknown Kubernetes API error';

module.exports = { kubeStatus, kubeMessage };
