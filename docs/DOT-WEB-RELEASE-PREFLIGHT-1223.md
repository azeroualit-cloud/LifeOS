# Web release preflight — 23 December (local)

The `scripts/site-effects1222.py` command now only builds the two local artifacts. Its historical `--publish SHA` flag always rejects before reading input, credentials or making a request; the HTML-only uploader has been removed. The previous path targeted only `lifeos`, pinned an earlier HTML hash, and could never ship the current backend changes. No workflow in this checkout invokes this script. Historical deployment workflows are distinct and have not been edited or repurposed.

## Evidence and gate

- Branch based on `17d9ce0f22d13919a4e820246f25066578290bcb` (web-max). The full paired deployed Worker is not present or verified; checked-in backend modules and generated activity Worker are not proof of the complete active deployment. Do not construct a fictitious release manifest or treat a matching HTML hash as authorization to deploy.
- `scripts/share-lifeos-data.py:118–124` verifies shared production `DB` bindings for `lifeos` and `lifeos-native-test`; the latter is not isolated staging. Historical `lifeos-site-deploy93.yml` pins unrelated UI/diary files, and `lifeos-bloomfoods-deploy93.yml` targets the shared app Worker and reads real account data. Never use these as synthetic staging.
- Actual 02:00 Rome read-only check: both public login HEAD requests failed host resolution; `api.cloudflare.com` DNS failed as well. No authenticated metadata reached. Credential presence does not establish access or validity. No tokens or private data were printed.

## Required before any separately authorized deployment

1. On a network-enabled authorized environment, use Cloudflare read-only API requests to `/accounts/{account}/workers/scripts/{script}/settings`, `/deployments`, `/versions`, and `/content/v2` for both actual Worker names. Confirm single active version (no unreviewed traffic split), fetch that exact module set, independently hash modules and HTML, compare with reviewed source; never print auth credentials or binding secret values. Verify actual route and relay target/tenant; record only non-secret identity and equality results. Fail closed if any observed metadata is missing, stale, unexpected or ambiguous.
2. Verify **distinct D1 IDs** for staging versus every production binding, and distinct staging relay and site routes; no production copy/import or personal records. Validate the paired UI and complete Worker artifact together with actual D1 receipt/atomicity/NOCASE/RETURNING tests and synthetic staging accounts. Older clients must fail closed on missing capabilities.
3. Freeze and compare exact reviewed UI + Worker hashes to the staging-tested pair. Re-check active metadata immediately before any authorized release; a changed version, route or binding invalidates evidence. Record rollback versions and route identity. This is a prerequisite checklist, not an executable deployment plan or permission to write. Actual publish remains intentionally unsupported until these facts can be verified.

## Local verification

Regression test rejected a perfectly matching historical candidate before its first artifact read (red on old publisher). New 8/8 site-builder tests pass; mocks reject unexpected artifact/credential reads and network access. Actual CLI `python -B scripts/site-effects1222.py --publish 5347995bc648578199f29363a687ce849f649c37bea0bf708a3fc8d455d42331` exits 1 with retirement message. Actual local builder produced identical prior verified artifacts: release SHA256 `5347995bc648578199f29363a687ce849f649c37bea0bf708a3fc8d455d42331`, guarded offline `b4de317736870a82d48ab81b8294343e6ce5386ef9c1215c9ccee4ddcc4924fe`; both unchanged after refused publish. No UI/backend/native source changed; no remote action or new test of D1/production.
