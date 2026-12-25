import { readonlyDB } from '../stage/readonly-db.mjs';
import { emergencyResponse } from '../stage/emergency.mjs';
import { dispatchAPI } from './dispatcher.mjs';
import { boundedJSON, problem, json } from '../common/http.mjs';
import { authenticate, passwordMatches, sessionCookie, validSession } from '../stage/auth.mjs';
import { handleLegacy } from '../stage/legacy.mjs';
import { clientScope } from '../common/hash.mjs';
const csp =
	"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
function protect(response, source, api, verifiedScope, sessionDenied) {
	const headers = new Headers(response.headers);
	for (const [k, v] of Object.entries({
		'content-security-policy': csp,
		'x-frame-options': 'DENY',
		'x-content-type-options': 'nosniff',
		'referrer-policy': 'no-referrer',
		'cache-control': 'no-store',
	}))
		headers.set(k, v);
	if (source) headers.set('x-lifeos-data-source', source);
	else headers.delete('x-lifeos-data-source');
	// Metadata belongs only to the authenticated adapter, never to caller input,
	// a handler's response headers, an HTML page or an unverified dataset.
	headers.delete('x-lifeos-access-denial');
	headers.delete('x-lifeos-verified-scope');
	if (api) {
		if (response.status === 401 || response.status === 403) {
			if (sessionDenied) headers.set('x-lifeos-access-denial', 'session');
			else if (verifiedScope) headers.set('x-lifeos-access-denial', 'resource');
		} else if (
			response.ok &&
			verifiedScope &&
			headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json'
		) {
			headers.set('x-lifeos-verified-scope', verifiedScope);
		}
	}
	return new Response(response.body, { status: response.status, headers });
}
function loginHTML(synthetic) {
	const title = synthetic ? 'LifeOS · test isolato' : 'LifeOS';
	return (
		'<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
		title +
		'</title><body><main><h1>' +
		title +
		'</h1>' +
		(synthetic ? '<p>Solo dati sintetici. Non usare credenziali reali.</p>' : '') +
		'<form id="login"><label>Utente<input name="user" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Accedi</button><p id="status" role="alert"></p></form></main><script src="/login.js" defer></script></body></html>'
	);
}
const loginJS =
	"document.querySelector('#login').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),status=document.querySelector('#status');try{const r=await fetch('/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:f.get('user'),password:f.get('password')})});if(r.ok)location.assign('/');else status.textContent='Accesso non disponibile o credenziali non valide';}catch{status.textContent='Accesso non disponibile';}});";
const retry = () =>
	new Response(JSON.stringify({ error: 'Too many sign-in attempts' }), {
		status: 429,
		headers: { 'content-type': 'application/json', 'retry-after': '60' },
	});
// Shared transport and authentication. Environment identity and rate-limit
// policy are injected by explicit stage/production entry points, never request.
export function createServiceWorker(policy) {
	return {
		async fetch(request, env) {
			let source = policy.synthetic ? 'synthetic-stage' : null,
				api = false,
				verifiedScope = null,
				sessionDenied = false;
			const finish = (r) => protect(r, source, api, verifiedScope, sessionDenied);
			try {
				const url = new URL(request.url),
					path = url.pathname;
				api = path.startsWith('/api/');
				const accessAuth = policy.authMode?.(env) === 'cloudflare-access';
				if (!policy.configured(env, url) || (!accessAuth && (typeof env.APP_PASSWORD !== 'string' || env.APP_PASSWORD.length < 24)))
					return finish(problem('Service not configured', 503));
				async function context() {
					const ctx = await policy.context(env);
					source = policy.synthetic ? 'synthetic-stage' : 'shared';
					if (api) verifiedScope = await clientScope(ctx.principal);
					return ctx;
				}
				if (accessAuth) {
					if (!(await policy.verifyAccess?.(request, env))) {
						sessionDenied = true;
						return finish(problem('Access denied', 403));
					}
					if (path === '/login') return finish(new Response(null, { status: 302, headers: { location: '/' } }));
					if (path === '/auth/login') return finish(problem('Use Cloudflare Access', 403));
				} else {
					if (request.method === 'GET' && path === '/login')
						return finish(new Response(loginHTML(policy.synthetic), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
					if (request.method === 'GET' && path === '/login.js')
						return finish(new Response(loginJS, { headers: { 'content-type': 'text/javascript; charset=utf-8' } }));
					if (request.method === 'POST' && path === '/auth/login') {
						if (request.headers.get('origin') !== url.origin) return finish(problem('Origin not allowed', 403));
						if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return finish(problem('JSON required', 415));
						if (policy.rateLimit && !(await policy.rateLimit(request, env))) return finish(retry());
						let input;
						try {
							input = await boundedJSON(request, 2000);
						} catch {
							return finish(problem('Invalid login', 400));
						}
						if (!(await passwordMatches(input?.user, input?.password, env.APP_PASSWORD)))
							return finish(problem('Invalid credentials', 401));
						// Authenticate before touching D1, but require a verified production
						// identity before minting the cookie or claiming a shared source.
						if (!policy.synthetic) await context();
						const response = json({}),
							headers = new Headers(response.headers);
						headers.set('set-cookie', await sessionCookie(env.APP_PASSWORD));
						return finish(new Response(response.body, { status: 200, headers }));
					}
					if (
						policy.rateLimit &&
						request.headers.get('authorization')?.startsWith('Basic ') &&
						!(await validSession(request, env.APP_PASSWORD)) &&
						!(await policy.rateLimit(request, env))
					)
						return finish(retry());
					if (!(await authenticate(request, env.APP_PASSWORD))) {
						sessionDenied = true;
						return finish(
							path.startsWith('/api/')
								? problem('Unauthorized', 401)
								: new Response(null, { status: 302, headers: { location: '/login' } }),
						);
					}
				}
				let ctx = await context();
				if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return finish(problem('Origin not allowed', 403));
				const access = policy.access(env);
				const frozen = emergencyResponse(request, access);
				if (frozen) return finish(frozen);
				if (access === 'read-only') ctx = { ...ctx, DB: readonlyDB(ctx.DB) };
				if (path.startsWith('/api/v2/')) return finish(await dispatchAPI(request, ctx));
				if (path.startsWith('/api/')) return finish(await handleLegacy(request, ctx));
				if (request.method === 'GET' && (path === '/' || /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(path)) && env.ASSETS)
					return finish(await env.ASSETS.fetch(request));
				return finish(problem('Not found', 404));
			} catch {
				return finish(problem('Service unavailable', 503));
			}
		},
	};
}
