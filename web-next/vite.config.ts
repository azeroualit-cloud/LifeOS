import { defineConfig } from 'vite';
export default defineConfig({
	server: { host: '127.0.0.1', strictPort: true, port: 5178, proxy: { '/api': { target: 'http://127.0.0.1:8788' } } },
	build: { target: 'es2022' },
});
