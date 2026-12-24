import { hubTables } from './schema.mjs';
const EV_DAY = /^\d{4}-\d{2}-\d{2}$/,
	EV_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const EV_PEOPLE_MODES = ['none', 'optional', 'required'];
const EV_KINDS = ['text', 'number', 'duration', 'choice', 'multi', 'bool', 'rating'];
export function evStr(v, max) {
	return String(v ?? '')
		.trim()
		.slice(0, max);
}
export function evPeopleList(v) {
	const seen = new Set(),
		out = [];
	for (const n of Array.isArray(v) ? v : []) {
		const s = evStr(n, 60);
		if (s && !seen.has(s)) {
			seen.add(s);
			out.push(s);
		}
		if (out.length >= 12) break;
	}
	return out;
}
function evValues(v) {
	const out = {};
	if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
	for (const [k, x] of Object.entries(v).slice(0, 24)) {
		const id = evStr(k, 40);
		if (!id) continue;
		if (Array.isArray(x)) {
			const l = x
				.map((i) => evStr(i, 80))
				.filter(Boolean)
				.slice(0, 30);
			if (l.length) out[id] = l;
		} else if (typeof x === 'boolean') out[id] = x;
		else if (typeof x === 'number' && Number.isFinite(x)) out[id] = x;
		else if (typeof x === 'string' && x.trim()) out[id] = x.trim().slice(0, 400);
	}
	return out;
}
/** Normalizza un evento. Con partial=true restituisce solo i campi presenti (null = toglie il campo). */
export function evCleanEntry(e, partial) {
	if (!e || typeof e !== 'object') throw Error('Evento non valido.');
	const out = {},
		has = (k) => Object.prototype.hasOwnProperty.call(e, k);
	if (!partial || has('day')) {
		const d = evStr(e.day, 10);
		if (!EV_DAY.test(d) || !Number.isFinite(Date.parse(d + 'T12:00:00Z')) || new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) !== d)
			throw Error('Giorno non valido.');
		out.day = d;
	}
	if (!partial || has('type')) {
		out.type = evStr(e.type, 60) || 'incontro';
	}
	if (has('time')) {
		const t = evStr(e.time, 5);
		if (t && !EV_TIME.test(t)) throw Error('Ora non valida.');
		out.time = t || null;
	}
	if (has('people') || has('person')) {
		const p = evPeopleList(has('people') ? e.people : [e.person]);
		out.people = p;
		out.person = p[0] || null;
	}
	if (has('values')) out.values = evValues(e.values);
	if (has('labels'))
		out.labels = (Array.isArray(e.labels) ? e.labels : [])
			.map((l) => evStr(l, 60))
			.filter(Boolean)
			.slice(0, 20);
	if (has('note')) out.note = evStr(e.note, 400) || null;
	if (!partial) {
		for (const k of ['time', 'note', 'person']) if (out[k] == null) delete out[k];
		if (!out.people) out.people = [];
		if (!out.values || !Object.keys(out.values).length) delete out.values;
		if (!out.labels || !out.labels.length) delete out.labels;
	}
	return out;
}
export function evApply(entry, patch) {
	const next = { ...entry };
	for (const [k, v] of Object.entries(patch)) {
		if (v == null || (Array.isArray(v) && !v.length && k === 'labels') || (k === 'values' && !Object.keys(v).length)) delete next[k];
		else next[k] = v;
	}
	if (!next.people) next.people = [];
	return next;
}
async function evMutate(env, key, limit, fn) {
	await hubTables(env);
	for (let attempt = 0; attempt < 5; attempt++) {
		const row = await env.DB.prepare('SELECT doc, modified FROM web_settings WHERE key = ?').bind(key).first();
		let doc = {};
		try {
			doc = row ? JSON.parse(row.doc || '{}') : {};
		} catch {
			throw Error('Registro non valido: ripristina prima i dati.');
		}
		if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Registro non valido: ripristina prima i dati.');
		const before = row ? Number(row.modified) : 0,
			out = fn(doc);
		if (!out.changed) return { saved: true, doc, modified: before, ...out.result };
		const text = JSON.stringify(out.doc);
		if (text.length > limit) throw Error("Troppi dati: il limite e' stato raggiunto.");
		const when = Math.max(Date.now(), before + 1);
		const r = row
			? await env.DB.prepare('UPDATE web_settings SET doc = ?, modified = ? WHERE key = ? AND modified = ? AND doc IS ?')
					.bind(text, when, key, before, row.doc)
					.run()
			: await env.DB.prepare('INSERT OR IGNORE INTO web_settings(key, doc, modified) VALUES (?,?,?)').bind(key, text, when).run();
		if (r?.meta?.changes ?? r?.changes) return { saved: true, doc: out.doc, modified: when, ...out.result };
	}
	throw Error('Troppe modifiche contemporanee: riprova.');
}
/** ops: [{op:"add", entry}, {op:"update", id, patch}, {op:"remove", id}] (max 100). */
export async function applyEventOps(env, ops) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw Error('Operazioni non valide.');
	const parsed = ops.map((o) => {
		const op = evStr(o?.op, 10);
		if (op === 'add') {
			const entry = evCleanEntry(o.entry);
			const id = evStr(o.entry?.id, 80);
			if (!id) throw Error("Manca l'id dell'evento.");
			return { op, id, entry };
		}
		if (op === 'update') {
			const id = evStr(o.id, 80);
			if (!id) throw Error("Manca l'id.");
			return { op, id, patch: evCleanEntry(o.patch || {}, true) };
		}
		if (op === 'remove') {
			const id = evStr(o.id, 80);
			if (!id) throw Error("Manca l'id.");
			return { op, id };
		}
		throw Error('Operazione sconosciuta.');
	});
	return evMutate(env, 'private-log', 400000, (doc) => {
		let entries = Array.isArray(doc.entries) ? doc.entries.slice() : [],
			changed = false;
		const missing = [];
		for (const o of parsed) {
			const i = entries.findIndex((x) => x && x.id === o.id);
			if (o.op === 'add') {
				const e = { id: o.id, ...o.entry };
				if (i >= 0) entries[i] = e;
				else entries.push(e);
				changed = true;
			} else if (i < 0) missing.push(o.id);
			else if (o.op === 'update') {
				entries[i] = evApply(entries[i], o.patch);
				changed = true;
			} else {
				entries.splice(i, 1);
				changed = true;
			}
		}
		return { changed, doc: { ...doc, entries }, result: { missing } };
	});
}
export function evCleanType(t, old) {
	if (!t || typeof t !== 'object') throw Error('Tipo non valido.');
	const name = evStr(t.name, 40);
	if (!name) throw Error('Il tipo ha bisogno di un nome.');
	const id =
		evStr(t.id, 60) ||
		(name
			.toLowerCase()
			.normalize('NFD')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 24) || 'tipo') +
			'-' +
			Math.random().toString(36).slice(2, 6);
	const used = new Set();
	const fields = (Array.isArray(t.fields) ? t.fields : [])
		.slice(0, 12)
		.map((f) => {
			const fname = evStr(f?.name, 40),
				kind = EV_KINDS.includes(f?.kind) ? f.kind : 'text';
			if (!fname) return null;
			let fid = evStr(f.id, 40) || 'f' + Math.random().toString(36).slice(2, 8);
			while (used.has(fid)) fid += 'x';
			used.add(fid);
			const out = { id: fid, name: fname, kind };
			if (kind === 'choice' || kind === 'multi')
				out.options = (Array.isArray(f.options) ? f.options : [])
					.map((o) => evStr(o, 40))
					.filter(Boolean)
					.slice(0, 30);
			if (kind === 'number' || kind === 'duration') {
				const u = evStr(f.unit, 12);
				if (u) out.unit = u;
			}
			return out;
		})
		.filter(Boolean);
	const out = {
		...(old || {}),
		id,
		name,
		icon: evStr(t.icon, 40) || 'sparkles',
		color: evStr(t.color, 20) || 'violet',
		private: t.private !== false,
		brush: !!t.brush,
		archived: !!t.archived,
		fields,
	};
	// PERSONAL-DYNAMIC-105: chi partecipa (none / optional / required), scelto nel tipo dall'app
	if (EV_PEOPLE_MODES.includes(t.people)) out.people = t.people;
	else if (!EV_PEOPLE_MODES.includes(out.people)) delete out.people;
	return out;
}
/** ops: {op:"upsertType", type}, {op:"removeType", id}, {op:"addPeople", names}, {op:"renamePerson", from, to}, {op:"archivePerson", name, archived?}. */
export async function applyTypeOps(env, ops) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 40) throw Error('Operazioni non valide.');
	await hubTables(env);
	// le rinomine delle persone toccano anche gli eventi: prima li riscrivo (operazione ripetibile), poi il documento dei tipi
	for (const o of ops) {
		if (o?.op !== 'renamePerson') continue;
		const from = evStr(o.from, 60),
			to = evStr(o.to, 60);
		if (!from || !to || from === to) continue;
		await evMutate(env, 'private-log', 400000, (doc) => {
			let changed = false;
			const entries = (Array.isArray(doc.entries) ? doc.entries : []).map((e) => {
				const list = Array.isArray(e.people) && e.people.length ? e.people : e.person ? [e.person] : [];
				if (!list.includes(from)) return e;
				changed = true;
				const people = [...new Set(list.map((n) => (n === from ? to : n)))];
				return { ...e, people, person: people[0] };
			});
			return { changed, doc: { ...doc, entries }, result: {} };
		});
	}
	const log = await env.DB.prepare("SELECT doc FROM web_settings WHERE key = 'private-log'").first();
	let entries = [];
	try {
		entries = JSON.parse(log?.doc || '{}').entries || [];
	} catch {
		entries = [];
	}
	return evMutate(env, 'event-types', 64000, (doc) => {
		const d = {
			version: 1,
			types: Array.isArray(doc.types) ? doc.types.slice() : [],
			labels: Array.isArray(doc.labels) ? doc.labels : [],
			people: Array.isArray(doc.people) ? doc.people.slice() : [],
		};
		let changed = false;
		const result = { archived: [], types: [] };
		for (const o of ops) {
			if (o.op === 'upsertType') {
				const i = o.type?.id ? d.types.findIndex((t) => t.id === o.type.id) : -1,
					t = evCleanType(o.type, i >= 0 ? d.types[i] : null);
				if (i >= 0) d.types[i] = t;
				else d.types.push(t);
				result.types.push(t.id);
				changed = true;
			} else if (o.op === 'removeType') {
				const i = d.types.findIndex((t) => t.id === o.id);
				if (i < 0) continue;
				// un tipo con eventi non si cancella: sparisce dai menu, gli eventi restano
				if (entries.some((e) => (e.type || 'incontro') === o.id)) {
					d.types[i] = { ...d.types[i], archived: true };
					result.archived.push(o.id);
				} else d.types.splice(i, 1);
				changed = true;
			} else if (o.op === 'addPeople') {
				for (const n of evPeopleList(o.names))
					if (!d.people.some((p) => p.name === n)) {
						d.people.push({ name: n });
						changed = true;
					}
			} else if (o.op === 'renamePerson') {
				const from = evStr(o.from, 60),
					to = evStr(o.to, 60);
				if (!from || !to || from === to) continue;
				d.people = d.people.filter((p) => p.name !== from);
				if (!d.people.some((p) => p.name === to)) d.people.push({ name: to });
				changed = true;
			} else if (o.op === 'archivePerson') {
				// archiviata: sparisce dai menu, gli eventi restano. archived:false la ripristina
				const name = evStr(o.name, 60);
				if (!name) continue;
				const archived = o.archived !== false,
					i = d.people.findIndex((p) => p.name === name);
				if (i >= 0) {
					const { archived: _old, ...rest } = d.people[i];
					d.people[i] = archived ? { ...rest, archived: true } : rest;
				} else d.people.push(archived ? { name, archived: true } : { name });
				changed = true;
			} else throw Error('Operazione sconosciuta.');
		}
		return { changed, doc: d, result };
	});
}

// LIFEOS_HEALTH_SYNC_106 (HEALTH-SYNC-106, Nas 13/12): copia 1:1 dei campioni di Apple Salute letti dall'iPhone
// (peso, nutrizione, allenamenti, passi come totale del giorno), tutto lo storico. Una riga per campione (uuid di Salute); quando un campione
// sparisce da Salute l'app manda il suo uuid e la riga viene tolta. Le righe con sync_id «lifeos-nutrition-…»
// sono le copie in Salute dei pasti del diario (web_food_diary): non sommarle al diario.
