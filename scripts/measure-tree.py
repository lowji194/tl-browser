import ctypes
import json
import pathlib
import sys
import time
from ctypes import wintypes as w

import psutil


class VM_COUNTERS_EX2(ctypes.Structure):
    _fields_ = [
        ("PeakVirtualSize", ctypes.c_size_t),
        ("VirtualSize", ctypes.c_size_t),
        ("PageFaultCount", w.ULONG),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
        ("PrivateUsage", ctypes.c_size_t),
        ("PrivateWorkingSetSize", ctypes.c_size_t),
        ("SharedCommitUsage", ctypes.c_ulonglong),
    ]


k32 = ctypes.WinDLL("kernel32", use_last_error=True)
ntdll = ctypes.WinDLL("ntdll")
k32.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
k32.OpenProcess.restype = w.HANDLE
k32.CloseHandle.argtypes = [w.HANDLE]
ntdll.NtQueryInformationProcess.argtypes = [
    w.HANDLE,
    ctypes.c_int,
    ctypes.c_void_p,
    w.ULONG,
    ctypes.c_void_p,
]


def snapshot(root_pid: int, expected_created: float | None = None) -> dict:
    try:
        root = psutil.Process(root_pid)
        if expected_created is not None and abs(root.create_time() - expected_created) > 1.0:
            return {}
        procs = [root] + root.children(recursive=True)
    except psutil.NoSuchProcess:
        return {}

    out = {}
    for p in procs:
        h = k32.OpenProcess(0x1000, False, p.pid)
        if not h:
            continue
        try:
            vm = VM_COUNTERS_EX2()
            length = w.ULONG()
            if ntdll.NtQueryInformationProcess(h, 3, ctypes.byref(vm), ctypes.sizeof(vm), ctypes.byref(length)) < 0:
                continue
            ct = p.cpu_times()
            io = p.io_counters() if hasattr(p, "io_counters") else None
            out[p.pid] = {
                "cpu": ct.user + ct.system,
                "privateWS": vm.PrivateWorkingSetSize,
                "workingSet": vm.WorkingSetSize,
                "commit": vm.PrivateUsage,
                "readBytes": io.read_bytes if io else 0,
                "writeBytes": io.write_bytes if io else 0,
                "name": p.name(),
                "created": p.create_time(),
            }
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
        finally:
            k32.CloseHandle(h)
    return out


def main() -> int:
    if len(sys.argv) < 5:
        print("Usage: measure-tree.py <root_pid> <seconds> <output_json> <stage> [expected_created_epoch]", file=sys.stderr)
        return 2

    root_pid = int(sys.argv[1])
    seconds = float(sys.argv[2])
    output_path = pathlib.Path(sys.argv[3])
    stage = sys.argv[4]
    expected_created = float(sys.argv[5]) if len(sys.argv) >= 6 else None

    logical_cpus = psutil.cpu_count() or 1
    psutil.cpu_percent(None)
    previous = snapshot(root_pid, expected_created)
    if not previous:
        print(f"No matching process tree for root PID {root_pid}", file=sys.stderr)
        return 1
    root_created = previous[root_pid]["created"]

    rows = []
    last = time.monotonic()
    started = last
    while time.monotonic() - started < seconds:
        time.sleep(1.0)
        current = snapshot(root_pid, root_created)
        now = time.monotonic()
        dt = max(now - last, 1e-6)
        cpu = sum(
            max(0.0, p["cpu"] - previous[pid]["cpu"])
            for pid, p in current.items()
            if pid in previous and p["created"] == previous[pid]["created"]
        ) / dt / logical_cpus * 100.0
        io_read_kb_s = sum(
            max(0, p["readBytes"] - previous[pid]["readBytes"])
            for pid, p in current.items()
            if pid in previous and p["created"] == previous[pid]["created"]
        ) / dt / 1024.0
        io_write_kb_s = sum(
            max(0, p["writeBytes"] - previous[pid]["writeBytes"])
            for pid, p in current.items()
            if pid in previous and p["created"] == previous[pid]["created"]
        ) / dt / 1024.0
        rows.append(
            {
                "elapsed": round(now - started, 3),
                "cpuPercent": cpu,
                "privateWSMB": sum(p["privateWS"] for p in current.values()) / (2 ** 20),
                "workingSetMB": sum(p["workingSet"] for p in current.values()) / (2 ** 20),
                "commitMB": sum(p["commit"] for p in current.values()) / (2 ** 20),
                "processCount": len(current),
                "ioReadKBps": round(io_read_kb_s, 2),
                "ioWriteKBps": round(io_write_kb_s, 2),
                "systemCPUPercent": psutil.cpu_percent(None),
                "availableRAMGB": psutil.virtual_memory().available / (2 ** 30),
            }
        )
        previous = current
        last = now

    output_path.parent.mkdir(parents=True, exist_ok=True)
    result = {
        "stage": stage,
        "rootPID": root_pid,
        "rootCreated": root_created,
        "logicalCPUs": logical_cpus,
        "seconds": round(time.monotonic() - started, 2),
        "samples": rows,
        "processes": previous,
    }
    output_path.write_text(json.dumps(result, indent=2), encoding="utf8")
    summary = {
        "stage": stage,
        "samples": len(rows),
        "avg": {
            key: round(sum(r[key] for r in rows) / max(len(rows), 1), 3)
            for key in ["cpuPercent", "privateWSMB", "workingSetMB", "commitMB", "processCount", "ioReadKBps", "ioWriteKBps"]
        },
    }
    print(json.dumps(summary), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
