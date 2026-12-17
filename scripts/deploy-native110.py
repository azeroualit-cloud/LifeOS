"""Only the pinned native service. Default to read-only checks."""
import os
from pathlib import Path
import runpy
import sys

root = Path(__file__).resolve().parent
load = runpy.run_path(str(root / 'deploy-expense-split109.py'))['load']
deployment = load('native110', 'deploy-unified-activities.py')
transform = runpy.run_path(str(root / 'd1-reads110.py'))['transform']
deployment.helpers.WORKERS = ['lifeos-native-test']
deployment.transform = lambda source: transform(source, native=True)
os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD', None)
if sys.argv[1:] != ['--publish']:
    os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
deployment.main(label='NATIVE_110_VERIFIED')
