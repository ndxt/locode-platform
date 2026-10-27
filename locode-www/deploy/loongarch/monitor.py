"""Record lab service RSS, CPU and machine memory without collecting command lines."""
import argparse
import json
import os
import pathlib
import subprocess
import time

p = argparse.ArgumentParser()
p.add_argument('--seconds', type=int, default=1800)
p.add_argument('--output', required=True)
a = p.parse_args()
services = ['locode-backend', 'locode-agent', 'locode-tasks', 'locode-redis', 'locode-web', 'vastbase']
previous = {}
started = time.monotonic()
with open(a.output, 'w', encoding='utf-8') as out:
    while time.monotonic() - started <= a.seconds:
        now = time.monotonic()
        memory = {}
        for line in pathlib.Path('/proc/meminfo').read_text().splitlines():
            key, value = line.split(':', 1)
            if key in ['MemTotal', 'MemAvailable', 'SwapTotal', 'SwapFree']:
                memory[key + 'KiB'] = int(value.split()[0])
        row = {'time': time.time(), 'memory': memory, 'services': {}}
        for name in services:
            try:
                pid = int(subprocess.check_output(['systemctl', 'show', '--property=MainPID', '--value', name], text=True).strip())
                if not pid:
                    row['services'][name] = {'pid': 0}
                    continue
                status = pathlib.Path(f'/proc/{pid}/status').read_text()
                rss = next(int(x.split()[1]) for x in status.splitlines() if x.startswith('VmRSS:'))
                stat = pathlib.Path(f'/proc/{pid}/stat').read_text().split(') ', 1)[1].split()
                ticks = int(stat[11]) + int(stat[12])
                old = previous.get(name)
                cpu = (ticks-old[2])/os.sysconf('SC_CLK_TCK')/(now-old[1])*100 if old and old[0] == pid else None
                previous[name] = (pid, now, ticks)
                row['services'][name] = {'pid': pid, 'rssKiB': rss, 'cpuPercentOfOneCore': cpu}
            except (OSError, ValueError, StopIteration):
                row['services'][name] = {'unavailable': True}
        out.write(json.dumps(row) + '\n')
        out.flush()
        time.sleep(5)
