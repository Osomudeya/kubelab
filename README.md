# KubeLab

[![GitHub stars](https://img.shields.io/github/stars/Osomudeya/kubelab?style=flat-square)](https://github.com/Osomudeya/kubelab/stargazers) [![GitHub forks](https://img.shields.io/github/forks/Osomudeya/kubelab?style=flat-square)](https://github.com/Osomudeya/kubelab/network)

Learn Kubernetes by running a small coffee shop on it.

You buy a coffee. Then you shut down the pod that served you, and you see what happens to your customers, your orders and your shop. Every pod is real, in a real Kubernetes cluster on your own computer.

![Lesson 1: both pods are gone, and customers get an error until Kubernetes starts new ones](docs/images/lesson.png)

You don't need to know Kubernetes. The seven lessons start from zero, and everything here is free.

## Quick Start

**1. Install three tools**

- [Docker](https://docs.docker.com/get-started/get-docker/), started, with at least 4 GB of memory
- [kind](https://kind.sigs.k8s.io/docs/user/quick-start/#installation), which makes a Kubernetes cluster inside Docker
- [kubectl](https://kubernetes.io/docs/tasks/tools/), the command line for Kubernetes

You also need about 8 GB of free disk space. On Windows, do everything inside WSL 2.

**2. Start your cluster**

```bash
git clone https://github.com/Osomudeya/kubelab.git
cd kubelab
./scripts/local-cluster.sh up
```

This takes a few minutes the first time. It is done when it prints `KubeLab is connected to your real cluster` and three nodes that are `Ready`.

**3. Open your shop: http://localhost:30080**

Look for **Connected to a real cluster** at the bottom of the page. Then press **Start lesson 1**.

**4. Watch the same pods in your terminal**

Keep this open next to the app. When you kill a pod in a lesson, you see it stop here too.

```bash
export KUBECONFIG="$PWD/kubelab.kubeconfig"
kubectl get pods -n kubelab -w
```

KubeLab uses its own `kubelab.kubeconfig` file, so your other clusters are not touched.

**When you are finished,** this deletes the cluster and the orders in it:

```bash
./scripts/local-cluster.sh down
```

## Simulations

Each lesson continues the story of the one before. You guess what will happen, do it yourself, see it live, and then read why. After a lesson, its guide has the `kubectl` commands and more detail.

| | Lesson | What you learn | Guide |
|---|---|---|---|
| 1 | Kill a pod | Kubernetes replaces a pod that stops | [Pod kill](docs/simulations/pod-kill.md) |
| 2 | Empty a computer | How to repair a node while the shop stays open | [Node drain](docs/simulations/node-drain.md) |
| 3 | Overload a pod | A CPU limit makes a pod slow, but doesn't stop it | [CPU stress](docs/simulations/cpu-stress.md) |
| 4 | Run out of memory | A memory limit stops the container, and it starts again | [OOMKill](docs/simulations/oomkill.md) |
| 5 | Turn off the database | Saved orders stay on a disk, not in the pod | [Database](docs/simulations/database.md) |
| 6 | Kill every pod | Why two copies are not always enough | [Cascading failure](docs/simulations/cascading.md) |
| 7 | Cut off a pod | A pod can be running and still get no customers | [Readiness](docs/simulations/readiness.md) |

Finished all seven? Try the [interview questions](docs/interview-prep.md).

## The full lab

Press **Open the full lab** to see the whole cluster and all seven lessons on one page. Scroll down for a live map of every node and pod.

![The full lab: 11 pods on three nodes, and the seven lessons](docs/images/dashboard.png)

## Grafana

Grafana draws the CPU, memory, restarts and errors of your pods. Open it at **http://localhost:30300** and log in with `admin` / `kubelab-grafana-2026`. Keep it next to the app during a lesson.

[Which chart to look at in each lesson](docs/observability.md)

## What runs in the cluster

| Pods | Count | Job |
|---|---|---|
| frontend | 2 | The web page |
| backend | 2 | The shop. These are the pods you kill |
| postgres | 1 | The database with your orders |
| prometheus, grafana, kube-state-metrics | 1 each | Measurements and charts |
| node-exporter | 1 per node | Measures each node |

That makes 11 pods on three nodes. [How it all fits together](docs/architecture.md)

## Something is wrong in production?

Start with [what you are seeing](docs/diagnose.md): exit code 137, slow answers, or errors on some requests. It leads you to the matching lesson and to the commands for your own cluster. In the full lab, the **I'm debugging...** button does the same.

## Other ways to run it

- **Build the cluster yourself,** with three virtual machines and MicroK8s: [setup guide](setup/k8s-cluster-setup.md). It takes longer, and you learn how nodes join a cluster. It needs [Multipass](https://multipass.run) and 12 GB of free memory.
- **Use a cluster you already have,** with two worker nodes: check that `kubectl config current-context` is the right cluster, then run `./scripts/deploy-all.sh`.
- **Only look around, without a cluster:** the [preview](setup/docker-compose-preview.md). Its pods are not real.

### Port forwarding

With your own cluster, open the app like this. Run each command in its own terminal and keep it open:

| | Command | Open |
|---|---|---|
| KubeLab | `kubectl port-forward -n kubelab svc/frontend 8080:80` | http://localhost:8080 |
| Grafana | `kubectl port-forward -n kubelab svc/grafana 3000:3000` | http://localhost:3000 |
| Prometheus | `kubectl port-forward -n kubelab svc/prometheus 9090:9090` | http://localhost:9090 |

## Troubleshooting

Run the `export KUBECONFIG` line from step 4 first if you used the quick start.

**"Docker isn't running"**: start Docker, wait until it is ready, and run `up` again. You can run `up` as often as you like.

**The page doesn't open**: run `kubectl get pods -n kubelab`. All 11 pods should be `Running`.

**A pod stays `Pending`**: run `kubectl describe pod -n kubelab <name>` and read the events at the end.

**The page says the pods are not real**: you opened the preview. Your cluster is at http://localhost:30080.

**Grafana has no data**: wait two or three minutes after the start.

**A lesson fails with 403**: run `kubectl apply -f k8s/security/rbac.yaml`.

**Start from zero**: run `./scripts/local-cluster.sh down`, then `up`.

## More guides

[All lessons in one page](docs/failure-scenarios.md) · [Architecture](docs/architecture.md) · [Security decisions](docs/security-decisions.md) · [What each script does](docs/scripts.md) · [Build your own images](setup/docker-setup.md) · [Contributing](CONTRIBUTING.md)

## Optional paid guides

You don't need these to use KubeLab. They are by the same author.

- [The Kubernetes Detective](https://osomudeya.gumroad.com/l/jabzk): a step-by-step way to find out why a pod is crashing
- [DevOps Operating System](https://osomudeya.gumroad.com/l/devops-atlas): a wider course with Linux, Git, Docker and Kubernetes

## License

[MIT](LICENSE)
