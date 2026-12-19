"""Query only public npm names and versions. Never send source or project manifests."""
import json
import re
import shutil
import subprocess
import time
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from inventory import require


def request(url, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers={
        'Content-Type': 'application/json', 'Accept': 'application/json',
        'User-Agent': 'signal-dependency-audit/1.0'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as response:
                return json.load(response)
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def osv(pairs, fetch=request):
    matches = defaultdict(set)
    for start in range(0, len(pairs), 300):
        pending = {pair: None for pair in pairs[start:start+300]}
        for _ in range(100):
            queries = [{'version': v, 'package': {'ecosystem': 'npm', 'name': n},
                        **({'page_token': token} if token else {})}
                       for (n, v), token in pending.items()]
            results = fetch('https://api.osv.dev/v1/querybatch', {'queries': queries})['results']
            require(isinstance(results, list) and len(results) == len(pending), 'incomplete OSV response')
            more = {}
            for pair, result in zip(pending, results):
                require(isinstance(result, dict) and not result.get('error'), 'OSV query failed')
                matches[pair].update(v['id'] for v in result.get('vulns', []))
                if result.get('next_page_token'):
                    more[pair] = result['next_page_token']
            pending = more
            if not pending:
                break
        require(not pending, 'unfinished OSV pagination')

    def details(key):
        require(re.fullmatch(r'[A-Za-z0-9_.-]+', key), 'unexpected advisory ID')
        item = fetch('https://api.osv.dev/v1/vulns/' + key)
        require(item['id'] == key, 'incorrect advisory')
        return {k: item.get(k) for k in ['id', 'aliases', 'modified', 'withdrawn', 'summary',
                                          'severity', 'database_specific', 'affected']}

    ids = sorted(set().union(*matches.values()))
    with ThreadPoolExecutor(max_workers=5) as pool:
        records = dict(zip(ids, pool.map(details, ids)))
    return {p: [records[k] for k in sorted(ids)] for p, ids in matches.items()}


def npm(pairs, fetch=request):
    records = {}
    for start in range(0, len(pairs), 250):
        chunk = pairs[start:start+250]
        body = defaultdict(list)
        for name, version in chunk:
            body[name].append(version)
        response = fetch('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk', body)
        require(isinstance(response, dict) and set(response) <= set(body), 'bad npm response')
        for key, rows in response.items():
            require(isinstance(rows, list), 'invalid npm records')
            for row in rows:
                require(row['url'] and row['vulnerable_versions'], 'incomplete npm advisory')
            records.setdefault(key, []).extend(rows)
    # Use the semver implementation supplied with the pinned npm distribution.
    root = Path(shutil.which("npm")).resolve().parents[1]
    program = """
    const semver = require(process.argv[1])
    const [pairs, data] = JSON.parse(require('fs').readFileSync(0, 'utf8'))
    const output = pairs.map(([name, version]) => {
        if (!semver.valid(version)) throw Error('Invalid package version')
        return (data[name] || []).filter(row => {
            if (!semver.validRange(row.vulnerable_versions)) throw Error('Invalid npm range')
            return semver.satisfies(version, row.vulnerable_versions)
        })
    })
    process.stdout.write(JSON.stringify(output))
    """
    raw = subprocess.check_output(['node', '-e', program, root / "node_modules/semver"],
                                  input=json.dumps([pairs, records]), text=True)
    return dict(zip(pairs, json.loads(raw), strict=True))
