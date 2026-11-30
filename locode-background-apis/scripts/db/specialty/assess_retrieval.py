"""Read-only evaluation of a frozen public catalog using specialty/search and specialty/read."""
import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


DEFAULT_CASES = Path(__file__).resolve().parents[4] / "locode-platform-core/src/test/resources/specialty/search-review-20261125.json"


def api_call(base, action, body):
    request = Request(base.rstrip("/") + "/" + action, data=json.dumps(body).encode("utf-8"),
                      headers={"Content-Type": "application/json"}, method="POST")
    with urlopen(request, timeout=30) as response:
        envelope = json.load(response)
    if envelope.get("code") != 0 or not isinstance(envelope.get("data"), dict):
        raise ValueError("Public query did not complete")
    return envelope["data"]


def position(refs, ref):
    return refs.index(ref) + 1 if ref in refs else None


def verify_detail(case, detail):
    if detail.get("ref") != case["ref"] or detail.get("contentHash") != case["contentHash"]:
        raise ValueError(f"Fixed version/hash changed: {case['ref']}")
    target = (case["sourceRef"], case["sourceAnchor"])
    used = {(s["ref"], s["anchor"]) for s in detail["entry"]["sourceRefs"]}
    cards = {(s["sourceId"] + "@" + s["version"], anchor["id"])
             for s in detail["sources"] for anchor in s["anchors"]}
    if target not in used or target not in cards:
        raise ValueError(f"Cannot locate cited anchor: {case['ref']}")


def validate(fixture):
    if fixture["schemaVersion"] != 1:
        raise ValueError("Unsupported case format")
    refs = {c["ref"] for c in fixture["cases"]}
    questions = [q for c in fixture["cases"] for q in c["queries"]]
    if len(refs) != len(fixture["cases"]) or not questions or len(set(questions)) != len(questions):
        raise ValueError("Empty or duplicated cases")
    for c in fixture["distinctCases"]:
        if len(set(c["distinctRefs"])) < 2 or not set(c["distinctRefs"]).issubset(refs):
            raise ValueError("Invalid non-merge controls")


def assess(fixture, lookup, detail):
    by_domain = defaultdict(Counter)
    misses, distinct = [], []
    exact_id = exact_title = 0
    for case in fixture["cases"]:
        fixed = detail(case)
        verify_detail(case, fixed)
        exact_id += int(position(lookup(fixed["entry"]["entryId"]), case["ref"]) is not None)
        exact_title += int(position(lookup(fixed["entry"]["title"]), case["ref"]) is not None)
        stats = by_domain[case["domain"]]
        for query in case["queries"]:
            hits = lookup(query)
            rank = position(hits, case["ref"])
            stats["questions"] += 1
            stats["foundAt10"] += 0
            stats["rankOne"] += 0
            stats["emptyPages"] += int(not hits)
            if rank:
                stats["foundAt10"] += 1
                stats["rankOne"] += int(rank == 1)
            else:
                misses.append({"domain": case["domain"], "query": query, "wanted": case["ref"], "results": hits})
    for c in fixture["distinctCases"]:
        hits = lookup(c["query"])
        distinct.append({"query": c["query"], "domain": c["domain"],
                         "ranks": {ref: position(hits, ref) for ref in c["distinctRefs"]}})
    total = sum(s["questions"] for s in by_domain.values())
    found = sum(s["foundAt10"] for s in by_domain.values())
    return {"labelStatus": fixture["labelStatus"], "currentEntriesAndAnchorsVerified": len(fixture["cases"]),
            "questions": total, "foundAt10": found, "recallAt10": found / total,
            "domains": dict(by_domain), "derivedDiagnostics": {"exactEntryIdAt10": exact_id, "exactTitleAt10": exact_title},
            "distinctControls": len(distinct), "misses": misses, "distinctCases": distinct}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--api-base", help="Full Java specialty endpoint, e.g. http://localhost:8080/apis/specialty")
    source.add_argument("--observations", type=Path, help="Recorded public response maps: search by query, read by entry ID")
    parser.add_argument("--output", type=Path, help="Save per-query misses and control ranks as JSON")
    args = parser.parse_args()
    fixture = json.loads(args.cases.read_text(encoding="utf-8"))
    validate(fixture)
    if args.api_base:
        url = urlsplit(args.api_base)
        if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password or url.query or url.fragment:
            parser.error("Use a public HTTP(S) specialty endpoint without credentials")
        def lookup(q):
            return [item["ref"] for item in api_call(args.api_base, "search", {"query": q, "limit": 10})["items"]][:10]

        def detail(c):
            return api_call(args.api_base, "read", {"entryId": c["ref"].split("@", 1)[0]})
    else:
        observed = json.loads(args.observations.read_text(encoding="utf-8"))

        def lookup(q):
            return observed["search"][q][:10]

        def detail(c):
            return observed["read"][c["ref"].split("@", 1)[0]]

    result = assess(fixture, lookup, detail)
    if args.output:
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: result[k] for k in ("labelStatus", "currentEntriesAndAnchorsVerified", "questions", "foundAt10", "recallAt10", "domains", "derivedDiagnostics", "distinctControls")},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
