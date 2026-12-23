"""Synthetic local preflight only. Never invoke a network publisher."""
import importlib.util
from pathlib import Path
import sys
import tempfile
import urllib.request
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('effects', Path(__file__).with_name('site-effects1222.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class SitePreflightTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.folder=Path(temp.name)
        self.base='<html>synthetic-reviewed-base</html>'
        self.original="<html>connect-src 'none'; synthetic-offline</html>"
        self.write('source.html',self.base)
        self.write('original.html',self.original)
        self.write('site-release.html','last-good-release')
        self.write('site-test.html','last-good-test')
        self.start(patch.object(m,'LOCAL',self.folder))
        self.start(patch.object(m,'BASE',m.digest(self.base)))
        self.start(patch.object(m,'LIVE',m.digest(self.base)))
        self.start(patch.object(m,'patch',lambda page:page))
        self.start(patch.object(m,'release_notes',lambda page:page+'-notes'))
        self.start(patch.object(m,'glass_rollout',lambda page:page))
        self.run_path=self.start(patch.object(m.runpy,'run_path',return_value={'patch_page':lambda page:page+'-migrated'}))
        self.network=self.start(patch.object(urllib.request,'urlopen',side_effect=AssertionError('unexpected network')))
        self.start(patch.object(sys,'argv',['site-effects1222.py']))

    def start(self,p):
        self.addCleanup(p.stop)
        return p.start()
    def write(self,name,value):
        (self.folder/name).write_bytes(value.encode())
    def assert_preserved(self):
        self.assertEqual((self.folder/'site-release.html').read_bytes(),b'last-good-release')
        self.assertEqual((self.folder/'site-test.html').read_bytes(),b'last-good-test')
        self.network.assert_not_called()

    def test_bad_base_sha_preserves_last_good_pair(self):
        self.write('source.html',self.base+'tampered')
        with self.assertRaisesRegex(ValueError,'Different starting page'):m.main()
        self.assert_preserved()

    def test_changed_effect_marker_preserves_last_good_pair(self):
        with patch.object(m,'LIVE','different-reviewed-sha'):
            with self.assertRaisesRegex(ValueError,'Previous release changed'):m.main()
        self.assert_preserved()

    def test_offline_input_without_csp_preserves_last_good_pair(self):
        self.write('original.html','<html>unsafe preview</html>')
        with self.assertRaisesRegex(ValueError,'Missing offline safeguards'):m.main()
        self.assert_preserved()

    def test_offline_migration_error_preserves_last_good_pair(self):
        def migrate(page):
            if page==self.original:raise ValueError('offline anchor drift')
            return page+'-migrated'
        self.run_path.return_value={'patch_page':migrate}
        with self.assertRaisesRegex(ValueError,'offline anchor drift'):m.main()
        self.assert_preserved()

    def test_migration_cannot_remove_offline_safeguard(self):
        def migrate(page):
            return page.replace("connect-src 'none'", "connect-src 'self'")
        self.run_path.return_value={'patch_page':migrate}
        with self.assertRaisesRegex(ValueError,'Missing offline safeguards'):m.main()
        self.assert_preserved()

    def test_stale_reviewed_output_sha_refuses_before_network(self):
        with patch.object(sys,'argv',['site-effects1222.py','--publish','stale-output-sha']):
            with self.assertRaisesRegex(ValueError,'HTML-only publisher retired'):m.main()
        self.assert_preserved()

    def test_historical_matching_publish_refuses_before_input_or_credentials(self):
        review = m.digest(self.base+'-migrated-notes')
        self.write('site-release.html',self.base+'-migrated-notes')
        with patch.object(sys,'argv',['site-effects1222.py','--publish',review]), \
             patch.object(Path,'read_bytes',side_effect=AssertionError('unexpected artifact read')), \
             patch.object(Path,'read_text',side_effect=AssertionError('unexpected credential read')):
            with self.assertRaisesRegex(ValueError,'HTML-only publisher retired'):m.main()
        self.assertEqual((self.folder/'site-release.html').read_text(encoding='utf8'),self.base+'-migrated-notes')
        self.assertEqual((self.folder/'site-test.html').read_bytes(),b'last-good-test')
        self.network.assert_not_called()
        self.run_path.assert_not_called()

    def test_glass_patch_failure_preserves_both_artifacts(self):
        with patch.object(m,'glass_rollout',side_effect=ValueError('glass anchor drift')):
            with self.assertRaisesRegex(ValueError,'glass anchor drift'):m.main()
        self.assert_preserved()

    def test_success_updates_both_local_artifacts(self):
        m.main()
        self.assertEqual((self.folder/'site-release.html').read_text(encoding='utf8'),self.base+'-migrated-notes')
        self.assertEqual((self.folder/'site-test.html').read_text(encoding='utf8'),self.original+'-migrated-notes')
        self.network.assert_not_called()

if __name__=='__main__':unittest.main()
