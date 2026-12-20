"""Start Verse on this PC for phones on the same private LAN.

Run from a regular terminal with Docker access. No API key is required.
--dry-run --address 192.168.1.20 validates the plan without network/Docker access
or filesystem changes. It does not launch containers or change firewall settings.
"""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_RANGES = tuple(ipaddress.ip_network(cidr) for cidr in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'))
VIRTUAL_PREFIXES = ('docker', 'br-', 'veth', 'virbr', 'tun', 'tap', 'wg', 'tailscale', 'lo')


def private_ipv4(value):
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return False
    return isinstance(address, ipaddress.IPv4Address) and any(address in network for network in PRIVATE_RANGES)


def choose_ipv4(interfaces, default_device=None):
    candidates = []
    for interface in interfaces:
        name = interface.get('ifname', '')
        if name.startswith(VIRTUAL_PREFIXES) or interface.get('operstate') not in ('UP', 'UNKNOWN'):
            continue
        for item in interface.get('addr_info', []):
            address = item.get('local', '')
            if item.get('family') == 'inet' and private_ipv4(address):
                candidates.append((0 if name == default_device else 1, name, address))
    if not candidates:
        raise RuntimeError('No private Wi-Fi/Ethernet IPv4 address was found. Connect this PC to your network, or pass --address YOUR_PC_LAN_IP.')
    return sorted(candidates)[0][2]


def detect_address():
    if not shutil.which('ip'):
        raise RuntimeError('The Linux ip command is unavailable. Pass --address YOUR_PC_LAN_IP.')
    try:
        interfaces = json.loads(subprocess.check_output(['ip', '-j', '-4', 'addr', 'show', 'scope', 'global'], text=True, stderr=subprocess.DEVNULL))
        routes = json.loads(subprocess.check_output(['ip', '-j', '-4', 'route', 'show', 'default'], text=True, stderr=subprocess.DEVNULL))
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        raise RuntimeError('Network addresses cannot be read from this terminal. Run in your regular terminal or pass --address YOUR_PC_LAN_IP.') from None
    return choose_ipv4(interfaces, routes[0].get('dev') if routes else None)


def settings(address):
    if not private_ipv4(address):
        raise ValueError('Use this PC’s private IPv4 address, such as 192.168.1.20. Public and loopback addresses are not accepted by this LAN launcher.')
    return {
        'VERSE_BIND_ADDRESS': address,
        'VERSE_WEB_ORIGINS': f'http://localhost:5173,http://127.0.0.1:5173,http://{address}:5173',
        'EXPO_PUBLIC_TRANSLATION_API_URL': f'http://{address}:8080',
        'VITE_TRANSLATION_API_URL': f'http://{address}:8080',
    }


def merge_env(original, updates):
    lines = []
    written = set()
    for line in original.splitlines():
        match = re.match(r'^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=', line)
        key = match.group(1) if match else None
        if key in updates:
            if key not in written:
                lines.append(f'{key}={updates[key]}')
                written.add(key)
        else:
            lines.append(line)
    missing = [(key, value) for key, value in updates.items() if key not in written]
    if missing and lines and lines[-1].strip():
        lines.append('')
    lines.extend(f'{key}={value}' for key, value in missing)
    return '\n'.join(lines) + '\n'


def configure_env(updates):
    path = ROOT / '.env'
    original = path.read_text() if path.exists() else ''
    updated = merge_env(original, updates)
    if original == updated:
        return
    backup = ROOT / '.env.pc-backup'
    if path.exists() and not backup.exists():
        # Preserve the old config once, without printing any existing values.
        descriptor = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, 'w') as output:
            output.write(original)
    descriptor, temporary = tempfile.mkstemp(prefix='.env.pc-', dir=ROOT)
    try:
        with os.fdopen(descriptor, 'w') as output:
            output.write(updated)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def compose(*args):
    return ['docker', 'compose', '-f', 'compose.yaml', '-f', 'compose.pc.yaml', *args]


def check_docker():
    if not shutil.which('docker'):
        raise RuntimeError('Docker is not installed. Install Docker Engine and Compose first.')
    result = subprocess.run(['docker', 'info', '--format', '{{.ServerVersion}}'], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError('Docker cannot be accessed from this terminal. Start Docker and run this launcher in your regular terminal with Docker access.')
    if subprocess.run(['docker', 'compose', 'version'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise RuntimeError('Docker Compose is unavailable. Install the Docker Compose plugin first.')


def wait_until_ready(address):
    endpoint = f'http://{address}:8080/healthz'
    # Local readiness checks must not go through a configured HTTP proxy.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        try:
            with opener.open(endpoint, timeout=3) as response:
                if response.status == 200 and json.load(response).get('ok') is True:
                    return True
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            pass
        time.sleep(3)
    return False


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--address', help='Override automatic private IPv4 detection')
    parser.add_argument('--dry-run', action='store_true', help='Print the plan; change no files and start no services')
    parser.add_argument('--stop', action='store_true', help='Stop this PC’s Verse containers, retaining models and data')
    args = parser.parse_args(argv)
    try:
        if args.stop:
            if args.dry_run:
                print(' '.join(compose('down')))
                return 0
            check_docker()
            return subprocess.run(compose('down'), cwd=ROOT).returncode
        if not args.dry_run:
            check_docker()
        address = args.address or detect_address()
        updates = settings(address)
        if args.dry_run:
            print('Dry run: no files, Docker state, or network settings will change.')
            for key, value in updates.items():
                print(f'{key}={value}')
            print(' '.join(compose('up', '-d', '--build')))
            return 0
        configure_env(updates)
        print(f'Configured the app to use http://{address}:8080', flush=True)
        print('Starting one translation worker on this PC. First launch downloads models and may take several minutes.', flush=True)
        subprocess.run(compose('config', '--quiet'), cwd=ROOT, check=True)
        subprocess.run(compose('up', '-d', '--build'), cwd=ROOT, check=True)
        print('Checking translation-server readiness…', flush=True)
        if not wait_until_ready(address):
            print('The server did not become ready. Inspect: docker compose -f compose.yaml -f compose.pc.yaml logs --tail=100', file=sys.stderr)
            return 1
        print(f'\nReady. On your phone, connected to the same Wi-Fi, open:\n  http://{address}:8080/healthz')
        print(f'Installed languages:\n  http://{address}:8080/v1/languages')
        print('Restart Expo/Vite so the app picks up the updated backend URL. Keep this PC awake and connected.')
        print('If the phone cannot connect, check Wi-Fi client isolation and the PC firewall for TCP 8080 on your private LAN.')
        print('Stop with: npm run pc:server:stop')
        return 0
    except KeyboardInterrupt:
        print('\nSetup interrupted. Containers may still be running; check Docker Compose status.', file=sys.stderr)
        return 130
    except (RuntimeError, ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f'PC server setup: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
