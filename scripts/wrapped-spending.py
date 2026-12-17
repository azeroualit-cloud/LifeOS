"""Restrict the shared annual and weekly web Wrapped accumulator to expenses."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

scripts = Path(__file__).resolve().parent
base = '0dd0d6c656c90aab18db3c9286d93b059eef9edcdfbf2f2aa8f86aa6604bf970'


def transform(source):
    if hashlib.sha256(source.encode()).hexdigest() != base:
        raise ValueError('Unexpected web module')
    head, page, tail = runpy.run_path(str(scripts/'diary-web110.py'))['embedded'](source)
    old = 'if (!r || !(a < 0) || t.type === "Entrata" || t.type === "Trasferimento") continue;'
    if page.count(old) != 1:
        raise ValueError('Unexpected Wrapped filter')
    page = page.replace(old, 'if (!r || !(a < 0) || t.type !== "Spesa") continue;')
    return head + json.dumps(page) + tail


if __name__ == '__main__':
    if sys.argv[1:] not in (['--audit'], ['--publish']):
        sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
    else:
        common = runpy.run_path(str(scripts/'deploy-expense-split109.py'))
        deploy = common['load']('wrapped_deploy', 'deploy-unified-activities.py')
        deploy.helpers.WORKERS = ['lifeos']
        deploy.active_module = common['page_module']
        deploy.transform = transform
        if sys.argv[1:] == ['--audit']:
            import os
            os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
        deploy.main(label='WRAPPED_SPENDING_VERIFIED', verification_delay=5)
