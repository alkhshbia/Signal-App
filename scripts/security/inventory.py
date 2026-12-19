"""Resolve the pnpm graph and bind it to the actual browser release."""
import io
import json
import subprocess
import sys
import posixpath
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'ci'))
from check import digest, lock_inventory, parse_lock, read, release, require

ASSETS = Path(__file__).with_name('assets.json')


def graph():
    text = Path('pnpm-lock.yaml').read_text()
    lock = parse_lock(text)
    pairs = {name + '@' + version: (name, version)
             for name, version, _, _ in lock_inventory(text)}
    snapshots = lock['snapshots']

    def snapshot_pair(key):
        base = key.split('(', 1)[0]
        require(base in pairs, 'missing package: ' + base)
        return pairs[base]

    def resolve(name, version):
        # Aliases reference the actual name and version. Keep peer suffixes
        # until the exact snapshot has been verified.
        key = name + '@' + version
        if key not in snapshots:
            key = version
        require(key in snapshots, 'missing snapshot: ' + name + '@' + version)
        return snapshot_pair(key)

    edges = defaultdict(set)
    for key, snapshot in snapshots.items():
        children = edges[snapshot_pair(key)]
        for group in ('dependencies', 'optionalDependencies'):
            for name, version in snapshot.get(group, {}).items():
                children.add(resolve(name, version))
    require(set(edges) == set(pairs.values()), 'missing lock resolution')
    paths = defaultdict(dict)
    for group, kind in [('dependencies', 'application'), ('optionalDependencies', 'application'),
                        ('devDependencies', 'tooling')]:
        queue = deque()
        for folder, importer in lock['importers'].items():
            for name, spec in importer.get(group, {}).items():
                version = spec['version']
                if version.startswith('link:'):
                    target = posixpath.normpath(posixpath.join(folder, version[5:]))
                    require(target == 'packages/' + name and target in lock['importers'],
                            'invalid workspace link: ' + name)
                    continue
                queue.append([resolve(name, version)])
        while queue:
            path = queue.popleft()
            pair = path[-1]
            if kind in paths[pair]:
                continue
            paths[pair][kind] = ['@'.join(p) for p in path]
            queue.extend(path + [p] for p in sorted(edges[pair]))
    require(set(paths) == set(edges), 'unclassified lock entries: ' + str(set(edges) - set(paths)))
    return edges, paths


def verify_assets(files, assets):
    expected = {p for p in files if p.startswith(('vendor/', 'connector/'))
                and p.endswith(('.js', '.cjs', '.mjs', '.zip'))}
    require(set(assets) == expected, 'unrecognized or missing asset')
    for name, item in assets.items():
        require(digest(files[name]) == item['sha256'], 'unreviewed bytes: ' + name)


def inspect_connector(data, item):
    # Parse static ESM requests with Node without evaluating connector code or data strings.
    parser = """
    const source = require('node:fs').readFileSync(0, 'utf8')
    const moduleInfo = new (require('node:vm').SourceTextModule)(source)
    console.log(JSON.stringify(moduleInfo.moduleRequests.map(request => request.specifier)))
    """
    with ZipFile(io.BytesIO(data)) as nested:
        pkg = json.loads(nested.read('package.json'))
        require((pkg['name'], pkg['version']) == (item['name'], item['version']), 'connector identity')
        require(not any(pkg.get(k) for k in ['dependencies', 'devDependencies',
                    'peerDependencies', 'optionalDependencies', 'bundledDependencies']),
                'connector needs independent dependency resolution')
        connector = {}
        for member in nested.namelist():
            if member.endswith('/'):
                continue
            require(member not in connector, 'duplicate connector member')
            raw = nested.read(member)
            connector[member] = digest(raw)
            if member.endswith(('.js', '.mjs', '.cjs')):
                imports = json.loads(subprocess.check_output(
                    ['node', '--experimental-vm-modules', '--no-warnings', '-e', parser], input=raw))
                for spec in imports:
                    if spec.startswith('node:'):
                        continue
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(member), spec))
                    require(spec.startswith(('./', '../')) and target in nested.namelist(),
                            'unclassified connector import')
        require('eios-connector.mjs' in connector, 'missing connector entry')
        return connector


def inspect_zip(archive, paths):
    release(archive)
    with ZipFile(archive) as z:
        files = {p: z.read(p) for p in z.namelist() if not p.endswith('/')}
    assets = read(ASSETS)
    verify_assets(files, assets)
    browser = defaultdict(set)
    connector = {}
    for path, data in files.items():
        if path in assets:
            item = assets[path]
            if path.endswith('.zip'):
                connector = inspect_connector(data, item)
            else:
                pair = (item['name'], item['version'])
                paths[pair]['vendor'] = [path]
                browser[pair].add(path)
        elif path.endswith(('.js', '.mjs', '.cjs')) and path != 'service-worker.js':
            sources = json.loads(files[path + '.map'])['sources']
            require(sources, 'empty source map: ' + path)
            for source in sources:
                if 'node_modules/' not in source:
                    continue
                # Resolve package versions using the exact frozen build installation.
                relative = source[source.index('node_modules/'):]
                require('..' not in Path(relative).parts and '\\' not in relative, 'invalid module path')
                prefix, module = relative.rsplit('node_modules/', 1)
                name = '/'.join(module.split('/')[:2 if module.startswith('@') else 1])
                manifest = read(Path(prefix + 'node_modules') / name / 'package.json')
                pair = (manifest['name'], manifest['version'])
                require(pair in paths, 'source map dependency outside lockfile: ' + str(pair))
                browser[pair].add(path)
    require(connector and any(x.startswith('assets/') for group in browser.values() for x in group),
            'incomplete connector or browser evidence')
    return browser, connector, {n: digest(b) for n, b in files.items()}


def ref(pair):
    return 'pkg:npm/' + quote(pair[0], safe='/') + '@' + quote(pair[1], safe='')


def build_inventory(archive, out, sha):
    edges, paths = graph()
    browser, connector, files = inspect_zip(archive, paths)
    assets = read(ASSETS)
    app = read('package.json')
    release_hash = digest(Path(archive).read_bytes())
    application = dict(type='application', name=app['name'], version=app['version'],
                       hashes=[{'alg': 'SHA-256', 'content': release_hash}],
                       **{'bom-ref': 'release:' + release_hash})
    components = []
    for pair in sorted(paths):
        components.append({'type': 'library', 'name': pair[0], 'version': pair[1],
                           'bom-ref': ref(pair), 'purl': ref(pair),
                           'scope': 'required' if browser.get(pair) else 'optional',
                           'properties': [{'name': 'signal:origin', 'value': json.dumps(paths[pair])},
                                          {'name': 'signal:bundle', 'value': json.dumps(sorted(browser.get(pair, [])))}]})
    for p in sorted(Path('packages').glob('*/package.json')):
        pkg = read(p)
        components.append({'type': 'library', 'name': pkg['name'], 'version': pkg['version'],
                           'bom-ref': 'workspace:' + pkg['name']})
    for name, asset in assets.items():
        if name.endswith('.zip'):
            components.append({'type': 'application', 'name': asset['name'], 'version': asset['version'],
                               'bom-ref': 'connector', 'hashes': [{'alg': 'SHA-256', 'content': asset['sha256']}]})
    relationships = [{'ref': ref(p), 'dependsOn': sorted(map(ref, deps))}
                     for p, deps in sorted(edges.items())]
    direct = [ref(p) for p, origins in paths.items() if any(len(path) == 1 for path in origins.values())]
    direct.extend(c['bom-ref'] for c in components if not c.get('purl'))
    relationships.append({'ref': application['bom-ref'], 'dependsOn': sorted(direct)})
    bom = {'bomFormat': 'CycloneDX', 'specVersion': '1.6', 'version': 1,
           'metadata': {'component': application, 'properties': [{'name': 'signal:commit', 'value': sha}]},
           'components': components,
           'dependencies': relationships}
    (out / 'release.cdx.json').write_text(json.dumps(bom, indent=2))
    evidence = dict(commit=sha, zip_sha256=release_hash, files=files, connector=connector,
                    assets=assets, lock_pairs=len(edges), browser_pairs=len(browser),
                    paths={ref(k): v for k, v in paths.items()})
    (out / 'coverage.json').write_text(json.dumps(evidence, indent=2))
    print(f'{len(edges)} lock pairs, {len(browser)} browser pairs including vendor, '
          f'{len(connector)} connector files, {len(files)} release files, SHA-256 {release_hash}')
    return paths, browser
