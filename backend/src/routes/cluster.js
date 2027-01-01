/**
 * Cluster status and information endpoints
 * Provides read-only access to cluster state (pods, nodes)
 */

const express = require('express');
const router = express.Router();
const { getK8sClient } = require('../k8s-client');
const logger = require('../middleware/logger');
const { k8sOperationCounter, k8sOperationDuration, podsRunningGauge, nodesReadyGauge } = require('../utils/metrics');

const { formatPod } = require('../utils/format-pod');
const { isControlPlane } = require('../utils/drain');
const { kubeStatus, kubeMessage } = require('../utils/kube-error');

const DEFAULT_NAMESPACE = 'kubelab';

// Simple in-memory cache for cluster status (2 second TTL)
let clusterStatusCache = null;
let cacheTimestamp = 0;
const CACHE_TTL = 2000; // 2 seconds

/**
 * GET /api/cluster/status
 * Returns current cluster status including pods and nodes
 * Cached for 2 seconds to reduce Kubernetes API calls
 */
router.get('/status', async (req, res, next) => {
  const startTime = Date.now();
  
  // Return cached response if still valid
  const now = Date.now();
  if (clusterStatusCache && (now - cacheTimestamp) < CACHE_TTL) {
    return res.json(clusterStatusCache);
  }
  
  try {
    const { k8sApi, coreV1Api, appsV1Api } = getK8sClient();
    
    const namespace = DEFAULT_NAMESPACE;

    logger.info('Fetching cluster status', { namespace });

    const [podsResponse, nodesResponse, database] = await Promise.all([
      k8sApi.listNamespacedPod(namespace),
      coreV1Api.listNode(),
      // Lets the UI offer "Restore" after a page reload. Optional: never fail the page for it.
      appsV1Api.readNamespacedStatefulSet('postgres', namespace)
        .then(({ body }) => ({
          desiredReplicas: body.spec?.replicas ?? 1,
          readyReplicas: body.status?.readyReplicas ?? 0
        }))
        .catch((err) => {
          logger.warn('Could not read postgres StatefulSet', { error: kubeMessage(err) });
          return null;
        })
    ]);

    const pods = podsResponse.body.items.map(formatPod);

    // Format node information
    const nodes = nodesResponse.body.items.map(node => ({
      name: node.metadata.name,
      // Standard kubeadm label OR MicroK8s-specific label
      role: isControlPlane(node) ? 'control-plane' : 'worker',
      status: node.status.conditions?.find(c => c.type === 'Ready')?.status || 'Unknown',
      unschedulable: node.spec.unschedulable || false,
      createdAt: node.metadata.creationTimestamp,
      addresses: node.status.addresses?.map(a => ({
        type: a.type,
        address: a.address
      })) || [],
      capacity: node.status.capacity,
      allocatable: node.status.allocatable
    }));

    const duration = (Date.now() - startTime) / 1000;
    k8sOperationDuration.observe({ operation: 'list', resource: 'pods' }, duration);
    k8sOperationCounter.inc({ operation: 'list', resource: 'pods', status: 'success' });
    k8sOperationCounter.inc({ operation: 'list', resource: 'nodes', status: 'success' });

    // Update gauge metrics
    const podsByStatus = pods.reduce((acc, pod) => {
      acc[pod.status] = (acc[pod.status] || 0) + 1;
      return acc;
    }, {});
    
    // Set pod metrics by status (reset first, or a status nobody has any more keeps its last value)
    podsRunningGauge.reset();
    Object.keys(podsByStatus).forEach(status => {
      podsRunningGauge.set({ namespace, status }, podsByStatus[status]);
    });
    
    // Set nodes ready count
    const readyNodesCount = nodes.filter(n => n.status === 'True').length;
    nodesReadyGauge.set(readyNodesCount);

    logger.info('Cluster status fetched successfully', {
      namespace,
      podCount: pods.length,
      nodeCount: nodes.length
    });

    const response = {
      success: true,
      data: {
        namespace,
        mock: false,
        // Grows with every change in the cluster. Each backend pod has its own cache, so the UI needs it to skip an older answer.
        version: podsResponse.body.metadata?.resourceVersion ?? null,
        pods,
        nodes,
        database,
        summary: {
          totalPods: pods.length,
          totalNodes: nodes.length,
          podsByStatus: pods.reduce((acc, pod) => {
            acc[pod.status] = (acc[pod.status] || 0) + 1;
            return acc;
          }, {}),
          nodesByRole: nodes.reduce((acc, node) => {
            acc[node.role] = (acc[node.role] || 0) + 1;
            return acc;
          }, {})
        },
        timestamp: new Date().toISOString()
      }
    };
    
    // Cache the response
    clusterStatusCache = response;
    cacheTimestamp = Date.now();
    
    res.json(response);
  } catch (error) {
    const duration = (Date.now() - startTime) / 1000;
    k8sOperationDuration.observe({ operation: 'list', resource: 'pods' }, duration);
    k8sOperationCounter.inc({ operation: 'list', resource: 'pods', status: 'error' });
    
    logger.error('Failed to fetch cluster status', { error: error.message, stack: error.stack });
    
    // Provide user-friendly error messages
    let userMessage = 'Failed to fetch cluster status';
    if (kubeStatus(error) === 403) {
      userMessage = 'Permission denied. Check RBAC permissions for the backend ServiceAccount.';
    } else if (kubeStatus(error) === 401) {
      userMessage = 'Authentication failed. Check Kubernetes API credentials.';
    } else if (error.message?.includes('ECONNREFUSED')) {
      userMessage = 'Cannot connect to Kubernetes API. Ensure the cluster is running and accessible.';
    } else if (error.message) {
      userMessage = `Failed to fetch cluster status: ${kubeMessage(error)}`;
    }
    
    const friendlyError = new Error(userMessage);
    friendlyError.statusCode = kubeStatus(error) || 500;
    next(friendlyError);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/cluster/events
// Returns recent Kubernetes events for the kubelab namespace.
// This is the equivalent of: kubectl get events -n kubelab --sort-by=lastTimestamp
// Events tell you what the cluster control-plane is actually doing:
//   - ReplicaSet created a pod (kill-pod recovery)
//   - Scheduler assigned a pod to a node
//   - Kubelet started a container
//   - OOMKilled a container (memory stress)
//   - Evicted a pod (node drain)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/events', async (req, res, next) => {
  try {
    const { coreV1Api } = getK8sClient();
    const limit = Math.min(Number(req.query.limit) || 40, 100);

    const eventsResponse = await coreV1Api.listNamespacedEvent(
      DEFAULT_NAMESPACE,
      undefined, undefined, undefined, undefined, undefined,
      1000 // the API returns events by name, not newest first, so trim only after sorting
    );

    const events = eventsResponse.body.items
      .map(e => ({
        type: e.type,                           // 'Normal' | 'Warning'
        reason: e.reason,                       // 'Killing', 'Scheduled', 'OOMKilling', etc.
        message: e.message,
        object: e.involvedObject?.name,
        kind: e.involvedObject?.kind,           // Pod | Node | Job | ReplicaSet
        timestamp: e.lastTimestamp || e.eventTime || e.firstTimestamp,
        count: e.count || 1,
      }))
      // Sort newest first so the feed shows latest at the top
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, limit);

    k8sOperationCounter.inc({ operation: 'list', resource: 'events', status: 'success' });

    res.json({ success: true, data: { events, namespace: DEFAULT_NAMESPACE } });
  } catch (error) {
    k8sOperationCounter.inc({ operation: 'list', resource: 'events', status: 'error' });
    logger.error('Failed to fetch cluster events', { error: error.message });
    next(error);
  }
});

module.exports = router;

