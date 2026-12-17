"""Reduce repeated queries within one authenticated web request."""
import hashlib
import os
from pathlib import Path
import runpy
import sys

BASE = '470e6219f7cae180b9586283ee0c10a8d94d085d9acea6675da391f1be4576cf'


def transform(source):
    if hashlib.sha256(source.encode()).hexdigest() != BASE:
        raise ValueError('Unexpected web module')
    source = source.replace('const scratch110 = {};', '''const scratch110 = {
        compareMonths: readMethods.has(method) && String(args[0]) + "-" + String(args[1]).padStart(2, "0") !== current
      };''', 1)
    start = source.index('    env.DB.prepare(', source.index('async function loadFinance('))
    end = source.index('    lightweight ? Promise.resolve', start)
    # First five queries are independent of year/month. Keep category queries,
    # utility settings and annual plans separate for each view.
    shared = source[start:end]
    tail = source.index('  const config = [', end)
    return source[:start] + '''    ...(lightweight && scratch?.monthInputs ? scratch.monthInputs : [
''' + shared + '''    ]),
''' + source[end:tail] + '''  if (scratch?.compareMonths && !scratch.monthInputs) {
    // Capture before the first computation can modify any rows.
    const inputs = structuredClone([m, e, c, snapshots, events]);
    if (!lightweight) {
      for (const row of inputs[0].results) {
        delete row.resolved_category;
        delete row.financial_category_id;
      }
    }
    scratch.monthInputs = inputs;
  }
''' + source[tail:]


if __name__ == '__main__':
    if sys.argv[1:] not in (['--audit'], ['--publish']):
        sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
    else:
        common = runpy.run_path(str(Path(__file__).with_name('deploy-expense-split109.py')))
        deployment = common['load']('month_deploy', 'deploy-unified-activities.py')
        deployment.helpers.WORKERS = ['lifeos']
        deployment.active_module = common['page_module']
        deployment.transform = transform
        os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD', None)
        if sys.argv[1:] == ['--audit']:
            os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
        deployment.main(label='WEB_MONTH_READS_VERIFIED')
