import contextlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('pc_server', Path(__file__).resolve().parents[1] / 'scripts' / 'pc_server.py')
pc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pc)


class PCServerTests(unittest.TestCase):
    def test_only_private_lan_addresses_are_accepted(self):
        for address in ['192.168.1.20', '10.1.2.3', '172.16.5.6']:
            self.assertTrue(pc.private_ipv4(address))
        for address in ['127.0.0.1', '0.0.0.0', '8.8.8.8', '169.254.1.2', '::1', 'localhost', '192.168.1.20; echo bad']:
            self.assertFalse(pc.private_ipv4(address))

    def test_detection_uses_default_physical_interface_and_ignores_docker(self):
        def interface(name, address):
            return {'ifname': name, 'operstate': 'UP', 'addr_info': [{'family': 'inet', 'local': address}]}
        items = [interface('docker0', '172.17.0.1'), interface('enp3s0', '192.168.1.30'), interface('wlp2s0', '192.168.1.20')]
        self.assertEqual(pc.choose_ipv4(items, 'wlp2s0'), '192.168.1.20')
        self.assertEqual(pc.choose_ipv4(items[:2], 'docker0'), '192.168.1.30')

    def test_no_lan_does_not_generate_a_fake_server_address(self):
        with self.assertRaises(RuntimeError):
            pc.choose_ipv4([{'ifname': 'lo', 'operstate': 'UNKNOWN', 'addr_info': [{'family': 'inet', 'local': '127.0.0.1'}]}])

    def test_env_updates_preserve_other_settings_and_are_repeatable(self):
        original = '# existing configuration\nOTHER_SECRET=keep-private\nexport VERSE_BIND_ADDRESS=127.0.0.1\nVERSE_BIND_ADDRESS=old\n'
        updates = pc.settings('192.168.1.20')
        result = pc.merge_env(original, updates)
        self.assertIn('OTHER_SECRET=keep-private\n', result)
        self.assertIn('# existing configuration\n', result)
        self.assertEqual(result.count('VERSE_BIND_ADDRESS='), 1)
        self.assertIn('EXPO_PUBLIC_TRANSLATION_API_URL=http://192.168.1.20:8080\n', result)
        self.assertEqual(pc.merge_env(result, updates), result)

    def test_config_backup_preserves_existing_content_privately(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(pc, 'ROOT', Path(temp)):
            path = Path(temp) / '.env'
            path.write_text('OTHER_SECRET=keep-private\n')
            pc.configure_env(pc.settings('192.168.1.20'))
            backup = Path(temp) / '.env.pc-backup'
            self.assertEqual(backup.read_text(), 'OTHER_SECRET=keep-private\n')
            self.assertEqual(backup.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            pc.configure_env(pc.settings('192.168.1.21'))
            self.assertEqual(backup.read_text(), 'OTHER_SECRET=keep-private\n')

    def test_dry_run_does_not_write_files_or_access_docker(self):
        output = io.StringIO()
        with patch.object(pc, 'check_docker', side_effect=AssertionError('unexpected Docker access')), patch.object(pc, 'configure_env', side_effect=AssertionError('unexpected write')), contextlib.redirect_stdout(output):
            self.assertEqual(pc.main(['--dry-run', '--address', '192.168.1.20']), 0)
        self.assertIn('http://192.168.1.20:8080', output.getvalue())
        self.assertIn('-f compose.pc.yaml up -d --build', output.getvalue())

    def test_docker_failure_does_not_change_configuration(self):
        with patch.object(pc, 'check_docker', side_effect=RuntimeError('Docker unavailable')), patch.object(pc, 'configure_env', side_effect=AssertionError('unexpected write')), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(pc.main(['--address', '192.168.1.20']), 1)


if __name__ == '__main__':
    unittest.main()
