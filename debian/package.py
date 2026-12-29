"""Archive the tracked RackView files with a pre-downloaded Linux Node binary."""
import hashlib
import io
import re
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src, dest = (Path(arg).resolve() for arg in sys.argv[1:])
dest.mkdir(exist_ok=True, parents=True)
tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=root).decode().split('\0')[:-1]
header = (root / 'debian/launcher.sh').read_text(encoding='utf-8').rstrip() + '\n'
script = (root / 'install.sh').read_text(encoding='utf-8')
version = re.search(r'file=node-v([\d.]+)-linux', script)[1]


def add(archive, name, data, mode=0o644):
    item = tarfile.TarInfo(name)
    item.mode, item.size = mode, len(data)
    archive.addfile(item, io.BytesIO(data))


def package(arch, cpu, db):
    name = f'node-v{version}-linux-{cpu}'
    binary = src / (name + '.tar.xz')
    checksum = re.search(rf'cpu={cpu}; hash=([0-9a-f]{{64}})', script)[1]
    if hashlib.sha256(binary.read_bytes()).hexdigest() != checksum:
        raise ValueError(f'Checksum failed: {binary}')
    with io.BytesIO() as raw:
        with tarfile.open(fileobj=raw, mode='w:gz', compresslevel=5) as out:
            for file in tracked:
                data = db if file == 'data/rackview.sqlite' else (root / file).read_bytes()
                if file.endswith(('.sh', '.service')):
                    data = data.replace(b'\r\n', b'\n')
                add(out, file, data, 0o755 if file.endswith('.sh') else 0o644)
            with tarfile.open(binary, 'r:xz') as dist:
                add(out, 'runtime/node', dist.extractfile(name + '/bin/node').read(), 0o755)
                add(out, 'runtime/LICENSE', dist.extractfile(name + '/LICENSE').read())
            add(out, 'runtime/arch', (arch + '\n').encode())
        payload = raw.getvalue()
    prefix = header.replace('@LINE@', str(header.count('\n') + 1)).replace('@ARCH@', arch)
    prefix = prefix.replace('@HASH@', hashlib.sha256(payload).hexdigest())
    target = dest / f'RackView-{arch}.run'
    target.write_bytes(prefix.encode() + payload)
    target.chmod(0o700)
    return hashlib.sha256(target.read_bytes()).hexdigest() + '  ' + target.name + '\n'


with tempfile.TemporaryDirectory() as tmp:
    snapshot = Path(tmp) / 'rackview.sqlite'
    live = sqlite3.connect((root / 'data/rackview.sqlite').as_uri() + '?mode=ro', uri=True)
    copy = sqlite3.connect(snapshot)
    live.backup(copy)
    live.close()
    if copy.execute('pragma integrity_check').fetchone() != ('ok',):
        raise ValueError('Invalid database')
    copy.close()
    data = snapshot.read_bytes()
    checks = package('amd64', 'x64', data) + package('arm64', 'arm64', data)
    (dest / 'SHA256SUMS').write_bytes(checks.encode())
    print(checks)
