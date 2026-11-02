"""Linux-only, 121 readonly resource snapshots at 15-second intervals."""
import datetime
import json
import os
from pathlib import Path
import subprocess
import sys
import time

if len(sys.argv) != 2:
    raise SystemExit("Usage: sudo python3 resource-sample.py NEW_PRIVATE_OUTPUT.jsonl")
output = Path(sys.argv[1])
with output.open("x"):
    pass
output.chmod(0o600)
for index in range(121):
    row = {
        "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "loadAverage": os.getloadavg(),
        "cpuCumulative": Path("/proc/stat").read_text().splitlines()[0],
        "memory": {
            line.split(":")[0]: line.split(":")[1].strip()
            for line in Path("/proc/meminfo").read_text().splitlines()
            if line.startswith(("MemTotal:", "MemAvailable:", "SwapTotal:", "SwapFree:"))
        },
        "services": {},
    }
    for name in ["locode-backend", "locode-agent", "locode-tasks", "locode-redis", "locode-web"]:
        row["services"][name] = subprocess.check_output(
            ["systemctl", "show", name, "-p", "MainPID", "-p", "ActiveState", "--value"],
            text=True,
        ).splitlines()
    row["processes"] = subprocess.check_output(["ps", "-eo", "pid,rss,comm"], text=True).splitlines()
    row["logBytes"] = subprocess.check_output(["du", "-sb", "/home/locode/logs"], text=True).split()[0]
    with output.open("a") as stream:
        stream.write(json.dumps(row) + "\n")
    if index < 120:
        time.sleep(15)
print("Resource sampling complete")
