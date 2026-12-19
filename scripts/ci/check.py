"""SM-01 checks. Run from the repository root with PyYAML installed."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

import yaml


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(path):
    return json.loads(Path(path).read_text())


def discover():
    baseline = set(Path('scripts/ci/baseline-tests.txt').read_text().splitlines())
    paths = sorted(str(p) for root in ('src', 'packages') for p in Path(root).rglob('*')
                   if 'node_modules' not in p.parts and re.search(r'\.(test|spec)\.[cm]?[jt]sx?$', p.name))
    require(len(baseline) >= 41, 'baseline test inventory is incomplete')
    require(baseline.issubset(paths), f'missing baseline suites: {baseline.difference(paths)}')
    return paths


def parse_lock(text):
    lock = yaml.load(text, Loader=getattr(yaml, 'CSafeLoader', yaml.SafeLoader))
    require(isinstance(lock, dict) and lock.get('lockfileVersion') == '9.0', 'invalid pnpm lockfile')
    for key in ('packages', 'snapshots', 'importers'):
        require(isinstance(lock.get(key), dict) and lock[key], 'missing ' + key)
    return lock


# Reviewed in-repository build-tool adapters that replace vulnerable registry
# packages through pnpm overrides. Their own dependencies are registry packages.
LOCAL_ADAPTERS = {'glob': 'scripts/glob-compat'}


def lock_inventory(text):
    entries = []
    for key, item in parse_lock(text)['packages'].items():
        name, _, version = key.rpartition('@')
        resolution = item.get('resolution', {})
        local = LOCAL_ADAPTERS.get(name)
        if local and version == 'file:' + local and resolution == {'directory': local, 'type': 'directory'}:
            entries.append((name, version, 'repository', local))
            continue
        integrity = resolution.get('integrity', '')
        require(name and version and set(resolution) == {'integrity'} and
                re.fullmatch(r'sha(?:1|256|384|512)-[A-Za-z0-9+/]+=*', integrity),
                'invalid registry resolution: ' + key)
        entries.append((name, version, 'registry.npmjs.org', integrity))
    return entries


def inventory():
    entries = lock_inventory(Path('pnpm-lock.yaml').read_text())
    root = read('package.json')
    workspaces = {}
    for path in sorted(Path('packages').glob('*/package.json')):
        pkg = read(path)
        name = pkg['name']
        require(name not in workspaces and root['dependencies'][name] == 'workspace:' + pkg['version'], name)
        workspaces[name] = {k: pkg.get(k, {}) for k in ('version', 'dependencies', 'peerDependencies', 'scripts')}
    for pkg in workspaces.values():
        for name, version in pkg['dependencies'].items():
            if name in workspaces:
                require(version == 'workspace:' + workspaces[name]['version'], f'internal dependency mismatch: {name}')
    public = {str(p): digest(p.read_bytes()) for p in sorted(Path('public').rglob('*')) if p.is_file()}
    with ZipFile('public/connector/eios-connector.zip') as connector:
        nested = {p: digest(connector.read(p)) for p in connector.namelist() if not p.endswith('/')}
        manifest = json.loads(connector.read('package.json'))
    print(json.dumps(dict(tests=discover(), workspaces=workspaces, assets=public,
                          connector=manifest, connector_files=nested, lock_entries=len(entries),
                          packages=len({e[0] for e in entries}), pairs=len({e[:2] for e in entries}),
                          lock_sha256=digest(Path('pnpm-lock.yaml').read_bytes()),
                          origins=sorted({e[2] for e in entries})), indent=2))


def check_jest(suites):
    expected = {p for p in discover() if p.startswith('src/')}
    actual = {s['file'] for s in suites}
    require(expected and expected == actual, f'Jest discovery mismatch: {expected ^ actual}')
    for suite in suites:
        require(suite['passed'] > 0 and not suite['failed'], f"no passing tests or failure: {suite['file']}")
    print(len(actual), 'Jest suites,', sum(s['passed'] for s in suites), 'passed,',
          sum(s['skipped'] for s in suites), 'skipped')


def lint_budget(results):
    require(results, 'no ESLint results')
    warnings = sum(entry['warningCount'] for entry in results)
    errors = sum(entry['errorCount'] for entry in results)
    print(f'{errors} errors and {warnings} warnings across {len(results)} files')
    for entry in results:
        for message in entry['messages']:
            print(entry['filePath'], message.get('line'), message.get('ruleId'), message['message'])
    require(errors == 0 and warnings == 0, 'ESLint must report zero errors and warnings')


def package_tests():
    files = [p for p in discover() if p.startswith('packages/')]
    require(files, 'no workspace tests')
    failed = []
    for path in files:
        print(path, flush=True)
        result = subprocess.run(['node', '--test', '--test-reporter=tap', path],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        print(result.stdout)
        if result.returncode or not re.search(r'^# pass [1-9]\d*$', result.stdout, re.M):
            failed.append(path)
    require(not failed, f'failed or empty workspace suites: {failed}')


def release(path):
    root = read('package.json')
    with ZipFile(path) as z:
        files = {}
        for item in z.infolist():
            name = item.filename
            require(not name.startswith('/') and '..' not in name.split('/') and '\\' not in name, name)
            if not item.is_dir():
                require(name not in files, f'duplicate ZIP entry: {name}')
                files[name] = z.read(item)
        for p in Path('public').rglob('*'):
            if p.is_file():
                require(files.get(p.relative_to('public').as_posix()) == p.read_bytes(), f'asset mismatch: {p}')
        manifest = json.loads(files['manifest.webapp'])
        config = json.loads(files['d2.config.json'])
        require(manifest['short_name'] == config['name'] == root['name'], 'incorrect identity')
        require(manifest['version'] == config['version'] == root['version'], 'incorrect version')
        require(manifest['launch_path'] == 'index.html' and files['index.html'], 'missing launch page')
        require(manifest['activities']['dhis']['namespace'] == config['dataStoreNamespace'] == 'signal-mgmt',
                'incorrect namespace')
        require(set(manifest['authorities']) == set(config['customAuthorities']), 'authority mismatch')
        require(any(re.fullmatch(r'assets/main-.*\.js', n) for n in files), 'missing application JS')
        # ZIP entry dates/order and this generated field are the only exclusions.
        manifest.pop('manifest_generated_at', None)
        files['manifest.webapp'] = json.dumps(manifest, sort_keys=True).encode()
        return {n: digest(files[n]) for n in sorted(files)}


def self_test():
    for fn, value in [(check_jest, []),
                      (lint_budget, [dict(warningCount=1, errorCount=0, messages=[])]), (lock_inventory, 'broken lock'),
                      (lock_inventory, Path('pnpm-lock.yaml').read_text().replace('integrity:', 'invalid:', 1)),
                      (lock_inventory, Path('pnpm-lock.yaml').read_text().replace(
                          'directory: scripts/glob-compat', 'directory: ../outside', 1))]:
        try:
            fn(value)
        except ValueError as error:
            print('Rejected as expected:', str(error)[:90])
        else:
            raise RuntimeError('negative fixture unexpectedly passed')


if __name__ == '__main__':
    command, *args = sys.argv[1:]
    if command == 'inventory':
        inventory()
    elif command == 'lint':
        lint_budget(read(args[0]))
    elif command == 'packages':
        package_tests()
    elif command == 'jest':
        check_jest(read(args[0]))
    elif command == 'release':
        print(json.dumps(release(args[0]), indent=2))
    elif command == 'self-test':
        self_test()
    else:
        raise SystemExit('unknown check')
