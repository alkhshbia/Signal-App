"""Build evidence first. A complete scan and an approved release are different decisions."""
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import feeds
from inventory import build_inventory, ref, require


def save(path, value):
    path.write_text(json.dumps(value, indent=2, sort_keys=True))


def scan(pairs, out, services=None):
    data, errors = {}, {}
    for name, query in (services or {'osv': feeds.osv, 'npm': feeds.npm}).items():
        try:
            result = query(pairs)
            require(set(result) == set(pairs), f'{name} skipped packages')
            save(out / (name + '.json'), {ref(p): result[p] for p in pairs})
            data[name] = result
            print(name, 'completed', len(result), 'queries')
        except Exception as exc:
            errors[name] = str(exc)[:300]
            print(name, 'incomplete', errors[name])
    require(not errors and set(data) == {'osv', 'npm'}, 'incomplete feeds: ' + str(errors))
    return data


def findings(paths, browser, data):
    for pair in sorted(paths):
        groups = []
        for source, entries in data.items():
            for item in entries[pair]:
                if item.get('withdrawn'):
                    continue
                if source == 'osv':
                    ids = {item['id'], *(item.get('aliases') or [])}
                    severity = (item.get('database_specific') or {}).get('severity') or 'UNKNOWN'
                    fixes = {event['fixed'] for a in item['affected'] if a['package']['name'] == pair[0]
                             for r in a.get('ranges', []) for event in r['events'] if 'fixed' in event}
                else:
                    ids = set(re.findall(r'GHSA-[\w-]+', item['url'])) or {'npm-' + str(item['id'])}
                    severity, fixes = item.get('severity') or 'UNKNOWN', set()
                group = dict(ids=ids, fixes=fixes, severity={severity.upper()}, sources={source})
                for old in groups[:]:
                    if old['ids'] & group['ids']:
                        for key in group:
                            group[key].update(old[key])
                        groups.remove(old)
                groups.append(group)
        for group in groups:
            item = {k: sorted(v) for k, v in group.items()}
            shipped = bool(browser.get(pair))
            yield dict(**item, package=ref(pair), paths=paths[pair],
                       files=sorted(browser.get(pair, [])),
                       exposure='browser' if shipped else 'build/test or optional',
                       os='review platform applicability', disposition='OPEN',
                       evidence=[f'{name}.json' for name in item['sources']],
                       owner='SM-03' if 'vendor' in paths[pair] else 'SM-04',
                       due='before release', expiry=None, retest='on every fix and before release')


def main(archive, folder, sha, gate=False):
    out = Path(folder)
    out.mkdir(parents=True, exist_ok=True)
    status = dict(commit=sha, scanner='signal-security/1', coverage='INCOMPLETE',
                  release='BLOCKED', started=datetime.now(timezone.utc).isoformat(),
                  feeds='OSV v1 querybatch and npm bulk v1, live APIs without snapshot IDs')
    save(out / 'status.json', status)
    try:
        paths, browser = build_inventory(archive, out, sha)
        # In-repository adapters are reviewed source, not registry versions.
        registry = {p: v for p, v in paths.items() if not p[1].startswith('file:')}
        results = scan(sorted(registry), out)
        rows = list(findings(registry, browser, results))
        save(out / 'findings.json', rows)
        status.update(coverage='COMPLETE_FOR_INVENTORY', processed=len(registry),
                      local_adapters=len(paths) - len(registry),
                      skipped=0, open=len(rows), shipped=sum(bool(r['files']) for r in rows),
                      newest_osv_update=max((v['modified'] for values in results['osv'].values()
                                             for v in values), default=None))
        for row in rows:
            print('OPEN', row['package'], ','.join(row['ids']), ','.join(row['severity']), row['exposure'])
        if rows:
            print('::warning::Unresolved package matches. Release blocked. See findings.json.')
        else:
            status['release'] = 'REQUIRES_REVIEW'
        if gate:
            require(not rows, 'release blocked by unresolved package matches')
    finally:
        status['finished'] = datetime.now(timezone.utc).isoformat()
        save(out / 'status.json', status)
        print(json.dumps(status))
        if os.environ.get('GITHUB_STEP_SUMMARY'):
            with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
                summary.write(f"## Dependency coverage — {status['coverage']}\n\n"
                              f"**Release status: {status['release']}**\n\n"
                              f"Versions checked by both feeds: {status.get('processed', 'unknown')}  \n"
                              f"Open matches: {status.get('open', 'unknown')}  \n"
                              f"Matches on shipped libraries: {status.get('shipped', 'unknown')}\n\n"
                              "Inspect the security artifact for paths, fixes and scope. "
                              "Version matches require reachability review.\n")


if __name__ == '__main__':
    main(*sys.argv[1:4], gate='--gate' in sys.argv[4:])
