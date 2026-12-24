import { readonlyDB } from './readonly-db.mjs';
import { emergencyResponse } from './emergency.mjs';
import { dispatchAPI } from '../http/dispatcher.mjs';
import { boundedJSON, problem, json } from '../common/http.mjs';
import { authenticate, passwordMatches, sessionCookie } from './auth.mjs';
import { stageContext } from './context.mjs';
import { handleLegacy } from './legacy.mjs';
const policy =
	"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const headers = {
	'content-security-policy': policy,
	'x-frame-options': 'DENY',
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'no-referrer',
	'cache-control': 'no-store',
	'x-lifeos-data-source': 'synthetic-stage',
};
function protect(response) {
	const all = new Headers(response.headers);
	for (const [k, v] of Object.entries(headers)) all.set(k, v);
	return new Response(response.body, { status: response.status, headers: all });
}
const loginHTML =
	'<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LifeOS test</title><body><main><h1>LifeOS · test isolato</h1><p>Solo dati sintetici. Non usare credenziali reali.</p><form id="login"><label>Utente<input name="user" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Accedi</button><p id="status" role="alert"></p></form></main><script src="/login.js" defer></script></body></html>';
const loginJS =
	"document.querySelector('#login').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),status=document.querySelector('#status');try{const r=await fetch('/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:f.get('user'),password:f.get('password')})});if(r.ok)location.assign('/');else status.textContent='Credenziali non valide';}catch{status.textContent='Accesso non disponibile';}});";
async function fetchStage(request, env) {
	const url = new URL(request.url),
		path = url.pathname;
	if (env.LIFEOS_STAGE_MODE !== 'synthetic' || typeof env.APP_PASSWORD !== 'string' || env.APP_PASSWORD.length < 24)
		return problem('Stage not configured', 503);
	if (request.method === 'GET' && path === '/login')
		return new Response(loginHTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
	if (request.method === 'GET' && path === '/login.js')
		return new Response(loginJS, { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
	if (request.method === 'POST' && path === '/auth/login') {
		if (request.headers.get('origin') !== url.origin) return problem('Origin not allowed', 403);
		if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return problem('JSON required', 415);
		let input;
		try {
			input = await boundedJSON(request, 2000);
		} catch {
			return problem('Invalid login', 400);
		}
		if (!(await passwordMatches(input?.user, input?.password, env.APP_PASSWORD))) return problem('Invalid credentials', 401);
		const response = json({});
		const h = new Headers(response.headers);
		h.set('set-cookie', await sessionCookie(env.APP_PASSWORD));
		return new Response(response.body, { status: 200, headers: h });
	}
	if (!(await authenticate(request, env.APP_PASSWORD)))
		return path.startsWith('/api/') ? problem('Unauthorized', 401) : new Response(null, { status: 302, headers: { location: '/login' } });
	let context;
	try {
		context = await stageContext(env);
	} catch {
		return problem('Synthetic stage identity unavailable', 503);
	}
	if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return problem('Origin not allowed', 403);
	const frozen = emergencyResponse(request, env.LIFEOS_STAGE_ACCESS);
	if (frozen) return frozen;
	if (env.LIFEOS_STAGE_ACCESS === 'read-only') context = { ...context, DB: readonlyDB(context.DB) };
	if (path.startsWith('/api/v2/')) return dispatchAPI(request, context);
	if (path.startsWith('/api/')) return handleLegacy(request, context);
	if (request.method === 'GET' && (path === '/' || /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(path)) && env.ASSETS)
		return env.ASSETS.fetch(request);
	return problem('Not found', 404);
}
export default {
	async fetch(request, env) {
		try {
			return protect(await fetchStage(request, env));
		} catch {
			return protect(problem('Stage unavailable', 503));
		}
	},
};
