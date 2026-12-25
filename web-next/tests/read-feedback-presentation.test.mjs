import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('ReadFeedback keeps independent loading and error siblings, including both simultaneously', async () => {
	const vite = await createServer({
		root: fileURLToPath(new URL('../', import.meta.url)),
		configFile: false,
		optimizeDeps: { noDiscovery: true, include: [] },
		server: { middlewareMode: true, hmr: false, watch: null, ws: false },
		appType: 'custom',
	});
	try {
		const { ReadFeedback } = await vite.ssrLoadModule('/src/ui/ReadFeedback.tsx');
		const render = (props = {}) =>
			renderToStaticMarkup(createElement(ReadFeedback, { retryLabel: 'Riprova', onRetry: () => {}, ...props }));
		const loading = '<p role="status">Aggiornamento.</p>';
		const error = '<p role="alert">Dati non disponibili.</p><button class="button button--secondary">Riprova</button>';
		assert.equal(render(), '');
		assert.equal(render({ loadingText: 'Aggiornamento.' }), loading);
		assert.equal(render({ errorText: 'Dati non disponibili.' }), error);
		assert.equal(render({ loadingText: 'Aggiornamento.', errorText: 'Dati non disponibili.' }), loading + error);
	} finally {
		await vite.close();
	}
});
