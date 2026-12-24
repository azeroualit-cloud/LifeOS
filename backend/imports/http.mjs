import { sha256 } from '../common/hash.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { legacyFoodImport } from '../nutrition/application/catalog.mjs';
import { legacyBloomImport } from '../bloom/application/legacy-import.mjs';
const rec = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const canonical = (v) =>
	String(v ?? '')
		.normalize('NFKC')
		.trim()
		.toLowerCase();
async function foodInputs(input) {
	if (!Array.isArray(input) || !input.length || input.length > 50) throw Error('Invalid food import');
	return Promise.all(
		input.map(async (f) => {
			if (!rec(f) || typeof f.name !== 'string' || !f.name.trim()) throw Error('Invalid food import');
			if (f.id != null) return f;
			const identity = [f.name, f.brand, f.family, f.measurementBasis ?? f.basis ?? 'g', f.supplementUnit].map(canonical);
			return { ...f, id: 'personal-import-' + (await sha256(JSON.stringify(identity))) };
		}),
	);
}
const omitted = new Set(['data', 'fileData', 'imageData', 'thumbnailData', 'binary', 'base64', 'fileBytes']);
function bloomInputs(input) {
	if (
		!rec(input) ||
		!Array.isArray(input.items ?? []) ||
		!Array.isArray(input.collections ?? []) ||
		(input.items ?? []).length > 50 ||
		(input.collections ?? []).length > 300
	)
		throw Error('Invalid Bloom import');
	const items = (input.items ?? []).map((item) => {
		if (!rec(item)) throw Error('Invalid Bloom import item');
		const clean = Object.fromEntries(Object.entries(item).filter(([k]) => !omitted.has(k)));
		if (Array.isArray(item.noteFiles)) {
			if (item.noteFiles.length > 40) throw Error('Invalid Bloom attachment count');
			clean.noteFiles = item.noteFiles.map((f) => ({ name: f?.name ?? f?.fileName, type: f?.type }));
		}
		for (const [k, max] of Object.entries({ title: 300, text: 200000, body: 200000, notes: 200000, url: 2000, urlString: 2000 }))
			if (clean[k] != null && (typeof clean[k] !== 'string' || clean[k].length > max)) throw Error('Invalid Bloom import field');
		if ((clean.tagIDs ?? clean.tags)?.length > 40) throw Error('Invalid Bloom tags');
		return clean;
	});
	return { items, collections: input.collections ?? [] };
}
export async function handleImport(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const url = new URL(request.url),
		guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 1200000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		return json(
			url.pathname.includes('/nutrition/')
				? await legacyFoodImport(DB, principal, ledgerScope, await foodInputs(input))
				: await legacyBloomImport(DB, principal, ledgerScope, bloomInputs(input)),
		);
	} catch (e) {
		return /^Invalid/.test(e.message) ? problem('Invalid import', 400) : problem('Import conflicts; existing data not overwritten', 409);
	}
}
