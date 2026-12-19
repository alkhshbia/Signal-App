import os
import tempfile
import unittest
from unittest.mock import patch
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

import feeds
import inventory
import scan


class SecurityChecks(unittest.TestCase):
    def test_offline_and_partial_results_fail_closed(self):
        def offline(pairs):
            raise OSError('offline fixture')

        for query in [offline, lambda pairs: {}]:
            with tempfile.TemporaryDirectory() as folder, redirect_stdout(StringIO()):
                with self.assertRaisesRegex(ValueError, 'incomplete feeds'):
                    scan.scan([('example', '1.0.0')], Path(folder),
                              {'osv': query, 'npm': lambda pairs: {p: [] for p in pairs}})

    @patch.dict(os.environ, {'GITHUB_STEP_SUMMARY': ''})
    def test_release_gate_and_failure_evidence(self):
        pair = ('example', '1.0.0')
        paths = {pair: {'vendor': ['vendor/example.js']}}
        browser = {pair: {'vendor/example.js'}}
        data = {'osv': {pair: []}, 'npm': {pair: [
            {'id': 1, 'url': 'https://example.invalid', 'severity': 'high'}]}}
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(StringIO()):
            status = Path(folder) / 'status.json'
            with patch.object(scan, 'build_inventory', return_value=(paths, browser)):
                with patch.object(scan, 'scan', return_value=data):
                    with self.assertRaisesRegex(ValueError, 'release blocked'):
                        scan.main('fixture', folder, 'test', gate=True)
                self.assertEqual(inventory.read(status)['shipped'], 1)
                self.assertEqual(inventory.read(status)['release'], 'BLOCKED')
                with patch.object(scan, 'scan', side_effect=OSError('offline')):
                    with self.assertRaises(OSError):
                        scan.main('fixture', folder, 'test')
                self.assertEqual(inventory.read(status)['coverage'], 'INCOMPLETE')

    def test_skipped_or_changed_asset(self):
        expected = {'vendor/test.js': {'sha256': inventory.digest(b'expected')}}
        for files in [{}, {'vendor/test.js': b'changed'}, {'vendor/extra.js': b'unknown'}]:
            with self.assertRaises(ValueError):
                inventory.verify_assets(files, expected)

    def test_batch_pagination_and_aliases(self):
        def fetch(url, body=None):
            if not body:
                return {'id': 'GHSA-example', 'aliases': ['CVE-example'], 'affected': []}
            if 'page_token' in body['queries'][0]:
                return {'results': [{'vulns': [{'id': 'GHSA-example'}]}]}
            return {'results': [{'next_page_token': 'more'}, {}]}

        pairs = [('example', '1.0.0'), ('example', '2.0.0')]
        npm = feeds.npm(pairs, lambda *args: {'example': [
            {'url': 'https://github.com/advisories/GHSA-example', 'vulnerable_versions': '<2.0.0'}]})
        matches = list(scan.findings(dict.fromkeys(pairs, {}), {}, {'osv': feeds.osv(pairs, fetch), 'npm': npm}))
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]['sources'], ['npm', 'osv'])
        self.assertEqual(matches[0]['ids'], ['CVE-example', 'GHSA-example'])

    def test_shipped_connector(self):
        filename = 'connector/eios-connector.zip'
        asset = inventory.read(inventory.ASSETS)[filename]
        raw = (Path('public') / filename).read_bytes()
        self.assertEqual(inventory.digest(raw), asset['sha256'])
        members = inventory.inspect_connector(raw, asset)
        self.assertIn('lib/ids.js', members)

    def test_local_adapter_is_not_queried(self):
        registry, local = ('glob14', '14.0.6'), ('glob', 'file:scripts/glob-compat')
        paths = {registry: {'tooling': ['glob@file:scripts/glob-compat', 'glob14@14.0.6']},
                 local: {'tooling': ['glob@file:scripts/glob-compat']}}
        data = {'osv': {registry: []}, 'npm': {registry: []}}
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(StringIO()):
            with patch.object(scan, 'build_inventory', return_value=(paths, {})):
                with patch.object(scan, 'scan', return_value=data) as query:
                    scan.main('fixture', folder, 'test', gate=True)
            self.assertEqual(query.call_args[0][0], [registry])
            status = inventory.read(Path(folder) / 'status.json')
            self.assertEqual((status['processed'], status['local_adapters'], status['open']), (1, 1, 0))

    def test_pnpm_graph(self):
        fixture = """
lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      app: {version: '1.0.0(peer@2.0.0)'}
      kit: {version: 'link:packages/kit'}
    devDependencies:
      peer: {version: 2.0.0}
  packages/kit: {}
packages:
  app@1.0.0: {resolution: {integrity: sha512-YQ==}}
  peer@2.0.0: {resolution: {integrity: sha512-Yg==}}
snapshots:
  app@1.0.0(peer@2.0.0):
    optionalDependencies: {alias: 'peer@2.0.0'}
  peer@2.0.0: {}
"""
        with patch.object(Path, 'read_text', return_value=fixture):
            edges, paths = inventory.graph()
        self.assertEqual(paths[('peer', '2.0.0')]['tooling'], ['peer@2.0.0'])
        self.assertEqual(edges[('app', '1.0.0')], {('peer', '2.0.0')})
        self.assertEqual(paths[('peer', '2.0.0')]['application'], ['app@1.0.0', 'peer@2.0.0'])
        for original, replacement in [('integrity:', 'tarball:'),
                                      ("alias: 'peer@2.0.0'", 'alias: missing'),
                                      ('link:packages/kit', 'link:../kit'),
                                      ('peer@2.0.0: {}', 'other@1.0.0: {}')]:
            with patch.object(Path, 'read_text', return_value=fixture.replace(original, replacement)):
                with self.assertRaises(ValueError):
                    inventory.graph()

    def test_discovery(self):
        edges, paths = inventory.graph()
        self.assertEqual(set(edges), set(paths))
        self.assertTrue(paths)
        with self.assertRaises(ValueError):
            feeds.osv([('example', '1.0.0')], lambda *a: {'results': []})


if __name__ == '__main__':
    unittest.main()
