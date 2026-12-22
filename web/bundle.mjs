import {build} from 'esbuild';

// ESM is the source format. A synchronous IIFE lets the existing page boot
// in the same order, including under file:// without a development server.
const bundle = await build({
  entryPoints:['core/index.js'], bundle:true, write:false,
  format:'iife', globalName:'LifeCore', platform:'browser',
  target:'es2021', charset:'utf8', legalComments:'inline'
});
process.stdout.write(bundle.outputFiles[0].text);
