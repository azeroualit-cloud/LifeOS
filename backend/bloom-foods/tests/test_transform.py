import importlib.util, pathlib, subprocess, tempfile, unittest
root = pathlib.Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location('d', root / 'scripts/deploy-bloom-foods-93.py')
d = importlib.util.module_from_spec(spec)
import os; os.chdir(root); spec.loader.exec_module(d)

class T(unittest.TestCase):
    def test_patches_web_worker_once_and_checks(self):
        src = (root / 'web/worker.mjs').read_text()
        out = d.transform(src)
        self.assertEqual(d.transform(out), out)
        self.assertEqual(out.count('await bloomFoodsAction(env, method, args)'), 1)
        with tempfile.TemporaryDirectory() as t:
            p = pathlib.Path(t) / 'w.mjs'; p.write_text(out, encoding='utf-8')
            subprocess.run(['node', '--check', str(p)], check=True)
    def test_replaces_formatted_previous_dispatch_block(self):
        src = (root / 'web/worker.mjs').read_text(encoding='utf-8')
        out = d.transform(src)
        previous = out.replace(d.MARKER + '\n', d.MARKER + '\n// previous module revision\n', 1)
        self.assertEqual(d.transform(previous), out)
    def test_generated_compatibility_dispatch_uses_shared_schema(self):
        with tempfile.TemporaryDirectory() as t:
            p = pathlib.Path(t) / 'legacy.mjs'
            p.write_text(d.module() + '\nexport { bloomFoodsAction, resetBloomFoodsForTests };\n', encoding='utf-8')
            script = pathlib.Path(t) / 'exercise.mjs'
            fixture = (root / 'backend/bloom-foods/tests/sqlite-env.mjs').as_uri()
            script.write_text(
                "import assert from 'node:assert/strict';\n"
                "import { bloomFoodsAction, resetBloomFoodsForTests } from './legacy.mjs';\n"
                + "import { env } from '" + fixture + "';\n"
                "const e = env(); resetBloomFoodsForTests();\n"
                "await bloomFoodsAction(e, 'saveFood', [{id:'test-supplement',name:'Magnesium',family:'supplement',calories:0,protein:0,carbohydrate:0,fat:0,fibre:0}]);\n"
                "assert.equal((await bloomFoodsAction(e, 'listFoods', [])).foods[0].name, 'Magnesium');\n"
                "await bloomFoodsAction(e, 'saveBloomItem', [{id:'test-note',title:'Synthetic note'}]);\n"
                "assert.equal((await bloomFoodsAction(e, 'getBloomItem', ['test-note'])).title, 'Synthetic note');\n"
                "assert.deepEqual((await bloomFoodsAction(e, 'getSettings', ['supplement-stacks'])).doc, {});\n"
                "assert.equal(await bloomFoodsAction(e, 'unknown', []), undefined);\n",
                encoding='utf-8')
            subprocess.run(['node', str(script)], check=True)
    def test_refuses_unknown_context(self):
        with self.assertRaises(RuntimeError): d.transform('export default {}')
if __name__ == '__main__': unittest.main()
