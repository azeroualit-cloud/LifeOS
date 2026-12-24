import { startLocal } from './server.mjs';
const app = await startLocal(8788);
console.log(`Dati sintetici: ${app.url}`);
for (const signal of ['SIGINT', 'SIGTERM'])
	process.once(signal, async () => {
		await app.close();
		process.exit(0);
	});
