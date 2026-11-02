"""Summarize readonly workload/resource evidence without publishing response bodies."""
import argparse
import collections
import datetime
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("requests")
parser.add_argument("resources")
parser.add_argument("output")
args = parser.parse_args()
rows = [json.loads(line) for line in Path(args.requests).read_text().splitlines()]
resources = [json.loads(line) for line in Path(args.resources).read_text().splitlines()]
assert rows and len(resources) >= 2, "Incomplete evidence"

def stats(values):
    values = sorted(values)
    if not values:
        return {"count": 0, "p50Ms": None, "p95Ms": None, "p99Ms": None, "maxMs": None}
    return {"count": len(values), **{
        name: values[min(int(len(values) * q), len(values) - 1)]
        for name, q in [("p50Ms", .5), ("p95Ms", .95), ("p99Ms", .99)]
    }, "maxMs": values[-1]}

def at(value):
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))

groups = collections.defaultdict(list)
minutes = collections.defaultdict(list)
for row in rows:
    route = row["path"].split("?")[0]
    if "ms" in row:
        groups[route].append(row["ms"])
    minutes[int((at(row["at"]) - at(rows[0]["at"])).total_seconds() // 60)].append(row)

def memory(row, name):
    return int(row["memory"][name].split()[0]) / 1024

busy = []
for previous, current in zip(resources, resources[1:]):
    before = [int(n) for n in previous["cpuCumulative"].split()[1:9]]
    after = [int(n) for n in current["cpuCumulative"].split()[1:9]]
    total = sum(after) - sum(before)
    idle = after[3] + after[4] - before[3] - before[4]
    if total > 0:
        busy.append(100 * (total - idle) / total)

rss = collections.defaultdict(list)
pids = collections.defaultdict(set)
for row in resources:
    processes = {}
    for line in row["processes"][1:]:
        fields = line.split()
        if len(fields) >= 3:
            processes[fields[0]] = int(fields[1]) / 1024
    for name, state in row["services"].items():
        pid = next((value for value in state if value.isdigit()), "0")
        pids[name].add(pid)
        if pid in processes:
            rss[name].append(processes[pid])

summary = {
    "businessWrites": False,
    "requestCount": len(rows),
    "unexpectedErrors": sum(not row["passed"] for row in rows),
    "missingLatencySamples": sum("ms" not in row for row in rows),
    "expectedDeniedResponses": sum(row.get("code") == 403 and row["expected"] == 403 for row in rows),
    "latencyIncludesExpectedDenials": True,
    "perRoute": {route: stats(values) for route, values in groups.items()},
    "perMinute": [{"minute": minute, "requests": len(values),
                   "unexpectedErrors": sum(not value["passed"] for value in values),
                   **stats([value["ms"] for value in values if "ms" in value])}
                  for minute, values in sorted(minutes.items())],
    "resourceSamples": len(resources),
    "resourceSampleSpanSeconds": (at(resources[-1]["at"]) - at(resources[0]["at"])).total_seconds(),
    "memoryAvailableMinMiB": min(memory(row, "MemAvailable") for row in resources),
    "swapUsedMaxMiB": max(memory(row, "SwapTotal") - memory(row, "SwapFree") for row in resources),
    "cpuBusyMax15SecondSamplePct": max(busy) if busy else None,
    "mainProcessRSSMaxMiB": {name: max(values) for name, values in rss.items()},
    "allServiceSamplesActive": all("active" in values for row in resources for values in row["services"].values()),
    "sampledMainPIDChanges": {name: len(values) - 1 for name, values in pids.items()},
    "logDirectoryBytesStart": int(resources[0]["logBytes"]),
    "logDirectoryBytesEnd": int(resources[-1]["logBytes"]),
    "logDirectoryNetGrowthBytes": int(resources[-1]["logBytes"]) - int(resources[0]["logBytes"]),
    "limits": ["Five sequential request workers with a one-second pause per three-call cycle",
               "No sustained business-write, browser-render, AI-throughput or production-capacity claim",
               "Memory/CPU/RSS sampled every 15 seconds; RSS is service MainPID only",
               "Log directory size difference is not cumulative bytes written",
               "Short acceptance reads and one temporary-table JDBC probe also ran during this window"]
}
Path(args.output).write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"requests": len(rows), "unexpectedErrors": summary["unexpectedErrors"],
                  "resourceSamples": len(resources), "output": str(Path(args.output))}))
