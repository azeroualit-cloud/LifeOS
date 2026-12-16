"""Deploy the reviewed page-only patch to lifeos, with active-version guard and rollback.

No app Worker, D1 mutation, IPA or release. Requires authorization for this specific deploy.
LIFEOS_BACKEND_AUDIT_ONLY=1 checks the live context without uploading.
"""
from pathlib import Path
import importlib.util


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def page_module(entry, parts):
    candidates = [name for name, kind, data in parts
                  if (name.endswith(('.js', '.mjs')) or 'javascript' in kind)
                  and b'APP_HTML' in data and b'function splitPlan(' in data]
    if len(candidates) != 1:
        raise RuntimeError('Expected exactly one expense page module; no writes.')
    return candidates[0]


if __name__ == '__main__':
    patch = load('expense_split_patch', 'fix-expense-split109.py')
    deployment = load('expense_split_deployment', 'deploy-unified-activities.py')
    deployment.helpers.WORKERS = ['lifeos']
    deployment.active_module = page_module
    deployment.transform = patch.transform
    deployment.main(label='EXPENSE_SPLIT_109_SITE_VERIFIED')
