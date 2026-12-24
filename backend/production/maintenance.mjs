const headers = { 'cache-control': 'no-store', 'retry-after': '120', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' };
// Temporary maintenance version during a verified database cutover. No bindings
// are read or written, including on legacy routes that normally initialize DDL.
export default {
	fetch(request) {
		const path = new URL(request.url).pathname;
		if (request.method === 'GET' && path === '/') {
			return new Response(
				'<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LifeOS - manutenzione</title><main><h1>LifeOS in aggiornamento</h1><p>I dati sono al sicuro. Gli inserimenti sono temporaneamente sospesi; attendi il ripristino prima di riprovare.</p></main></html>',
				{
					status: 503,
					headers: {
						...headers,
						'content-type': 'text/html; charset=utf-8',
						'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
					},
				},
			);
		}
		return new Response(JSON.stringify({ error: 'Maintenance: pending writes not accepted' }), {
			status: 503,
			headers: { ...headers, 'content-type': 'application/json' },
		});
	},
};
