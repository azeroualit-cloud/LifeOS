"""Verify the current offline site and atomically refresh only its local demo ZIP."""
from hashlib import sha256
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
PREVIEW = WEB / 'local-preview'
OUTPUT = PREVIEW / 'LifeOS-Sito-Locale.zip'


def main():
    pages = {name: (PREVIEW / name).read_bytes() for name in ('index.html', 'original.html')}
    for name, content in pages.items():
        if b"connect-src 'none'" not in content or b'mode = "demo"; model = new LocalModel' not in content:
            raise ValueError(f'Offline safeguards missing from {name}')
    subprocess.run(['node', 'web/tests/verify-candidate.mjs'], cwd=ROOT, check=True)
    for name, content in pages.items():
        if content != (PREVIEW / name).read_bytes():
            raise ValueError(f'{name} changed during verification')
    with NamedTemporaryFile(dir=PREVIEW, suffix='.zip', delete=False) as handle:
        temp = Path(handle.name)
    try:
        with ZipFile(temp, 'w', ZIP_DEFLATED) as archive:
            for name, content in pages.items():
                archive.writestr(name, content)
            for license_file in sorted((WEB / 'mock/vendor').iterdir()):
                if license_file.suffix in ('.md', '.txt'):
                    archive.write(license_file, 'licenze/' + license_file.name)
            archive.writestr('LEGGIMI.txt', 'Estrai la cartella e apri index.html in Chrome. '
                             'I dati sono simulati. Seleziona “Prova 2 → 3 capsule” e modifica la dose nella sezione Integratori. Usa “Confronta originale” per vedere la versione precedente. '
                             'Le modifiche locali non vengono sincronizzate con LifeOS.')
        with ZipFile(temp) as archive:
            if archive.testzip() or any(archive.read(k) != v for k, v in pages.items()):
                raise ValueError('ZIP verification failed')
        temp.replace(OUTPUT)
        print(OUTPUT.name, 'index.html SHA256', sha256(pages['index.html']).hexdigest())
    finally:
        temp.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
