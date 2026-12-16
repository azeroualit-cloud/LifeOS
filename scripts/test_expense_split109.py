import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('expense_split', ROOT / 'scripts/fix-expense-split109.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)
PAGE = (ROOT / 'web/tests/fixtures/expense-split-destination109.js').read_text(encoding='utf-8')
audit_spec = importlib.util.spec_from_file_location('expense_audit', ROOT / 'scripts/audit-expense-split109.py')
audit_module = importlib.util.module_from_spec(audit_spec)
audit_spec.loader.exec_module(audit_module)


class PagePatchTests(unittest.TestCase):
    def test_only_page_changes_and_patch_is_idempotent(self):
        before, after = 'const before = 1;\nvar APP_HTML = ', ';\nconst after = 2;'
        source = before + json.dumps(PAGE) + after
        result = patch.transform(source)
        self.assertEqual(result, before + json.dumps(patch.patch_page(PAGE), ensure_ascii=True) + after)
        self.assertEqual(patch.transform(result), result)

    def test_missing_or_duplicate_context_stops_patch(self):
        for page in [PAGE.replace(patch.OLD_DEFAULT, ''), PAGE + patch.OLD_CHOICE]:
            with self.assertRaises(RuntimeError):
                patch.patch_page(page)

    def test_partial_marker_stops_patch(self):
        with self.assertRaises(RuntimeError):
            patch.patch_page(PAGE + patch.MARKER)

    def test_ambiguous_embedded_page_stops_patch(self):
        with self.assertRaises(RuntimeError):
            patch.transform('var APP_HTML = "x"; var APP_HTML = "y";')


class AuditTests(unittest.TestCase):
    def run_audit(self, shares, linked=True):
        state = {'plans': {}, 'payments': {'p': {'status': 'posted', 'movementId': 1,
                 'planId': 'legacy-extra-2', 'amountCents': 4000, 'legacy': True}}}

        def query(sql, params=None):
            if 'p.recovery_json' in sql:
                return [{'amount': -50, 'recovery_json': json.dumps(shares)}]
            if 'SELECT document' in sql:
                return [{'document': json.dumps(state)}]
            if 'FROM movements WHERE' in sql:
                return [{'source_row': 1, 'amount': -100, 'status': 'Eseguito', 'movement_type': 'Spesa'}]
            if 'FROM extraordinary_movement_links' in sql:
                return [{'cycle_id': 2, 'movement_source_row': 1, 'attributed_cents': 4000, 'role': 'payment'}] if linked else []
            raise AssertionError('Unexpected audit query')

        return audit_module.audit(query)

    def test_explicit_partial_legacy_payment_is_valid(self):
        result = self.run_audit([{'month': '2027-01', 'amount_cents': 2500}, {'month': '2027-02', 'amount_cents': 2500}])
        self.assertEqual(result['flags'], {})
        self.assertEqual(result['verified_legacy_partial_payments'], 1)

    def test_old_one_cent_bug_is_detected(self):
        result = self.run_audit([{'month': '2027-01', 'amount_cents': 1}, {'month': '2027-02', 'amount_cents': 0}])
        self.assertEqual(result['flags']['one_cent_multimonth_review_required'], 1)

    def test_unexplained_partial_payment_is_detected(self):
        result = self.run_audit([{'month': '2027-01', 'amount_cents': 5000}], linked=False)
        self.assertEqual(result['flags']['payment_amount_mismatch'], 1)


if __name__ == '__main__':
    unittest.main()
