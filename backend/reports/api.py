"""GET /headcount and GET /flags"""
from collections import defaultdict
from common import table, scan_all, seconds, person, reply, allowed

WINDOW, LIMIT = 60, 3  # 3+ different passes from one attendee device within 60 s

def flags_for(scans, dupes):
    flags = []
    def add(kind, message, time):
        flags.append({"type": kind, "message": message, "time": int(time)})

    devices, passes, repeats = defaultdict(list), defaultdict(list), defaultdict(list)
    for s in scans + dupes:
        passes[s["passId"]].append(s)
    for s in scans:
        if s.get("deviceId"):
            devices[s["deviceId"]].append((int(s["scanTime"]), s["passId"]))
    for d in dupes:
        repeats[d["passId"]].append(int(d["scanTime"]))

    for device, hits in devices.items():
        hits.sort()
        for t, _ in hits:
            ids = {p for u, p in hits if t <= u <= t + WINDOW}
            if len(ids) >= LIMIT:
                add("Possible proxy", f"Device {device} checked in {len(ids)} passes within {WINDOW} s", t)
                break
    for pass_id, times in repeats.items():
        add("Duplicate attempt", f"Pass {pass_id} was tried again {len(times)} time(s)", max(times))
    for pass_id, rows in passes.items():
        scanners = sorted({r["scannerId"] for r in rows} - {"unknown"})
        if len(scanners) > 1:
            add("Two scanners", f"Pass {pass_id} scanned at {', '.join(scanners)}",
                max(r["scanTime"] for r in rows))
    return sorted(flags, key=lambda f: -f["time"])

def handler(event, _):
    if not allowed(event):
        return reply(403, {"error": "Not allowed"})
    people = {}
    scans = []
    for row in scan_all("SCANLOGS_TABLE"):
        who = people.get(row["passId"]) or people.setdefault(row["passId"], person(row["passId"]))
        ok = row.get("result") == "ok"
        scans.append({**row, "name": who["name"], "scanTime": seconds(row["scannedAt"]),
                      "deviceId": who["deviceId"] if ok else None})
    path = event.get("rawPath") or event.get("path", "")
    if path.endswith("/flags"):
        dupes = [{**d, "scanTime": seconds(d["attemptedAt"])} for d in scan_all("DUPLICATES_TABLE")]
        return reply(200, {"flags": flags_for(scans, dupes)})

    head = table("HEADCOUNT_TABLE").get_item(Key={"eventId": "all"}).get("Item", {})
    recent = sorted((s for s in scans if s.get("result") == "ok"),
                    key=lambda s: s["scanTime"], reverse=True)[:10]
    return reply(200, {"count": len(head.get("passIds", [])), "recent": [
        {k: s[k] for k in ("scanId", "name", "scannerId", "scanTime")} for s in recent]})
