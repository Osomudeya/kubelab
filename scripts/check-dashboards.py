#!/usr/bin/env python3
"""The Grafana dashboard exists twice: as JSON, and inside grafana.yaml. Fail if the queries differ."""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent / "k8s" / "observability"


def queries(dashboard):
    dashboard = dashboard.get("dashboard", dashboard)
    return {p["title"]: [t["expr"] for t in p.get("targets", [])] for p in dashboard["panels"]}


standalone = queries(json.loads((root / "dashboards" / "cluster-health.json").read_text()))
# The embedded copy is an indented block that starts with "{" and ends at the same indent.
for block in re.finditer(r"^( +)\{\n.*?^\1\}$", (root / "grafana.yaml").read_text(), re.S | re.M):
    try:
        data = json.loads(block.group(0))
    except json.JSONDecodeError:
        continue
    if "panels" in data.get("dashboard", data):
        embedded = queries(data)
        break
else:
    sys.exit("No dashboard found in grafana.yaml")

different = [t for t in standalone.keys() | embedded.keys() if standalone.get(t) != embedded.get(t)]
if different:
    sys.exit("Dashboard copies differ: " + ", ".join(sorted(different)))
print(f"Both copies match ({len(standalone)} panels)")
