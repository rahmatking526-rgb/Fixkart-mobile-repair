// Bundles src/ into public/. Only needed after editing the frontend (npm install && npm run build).
import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';
await build({ entryPoints: ['src/main.jsx'], bundle: true, minify: true, format: 'iife', outfile: 'public/app.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'info' });
copyFileSync('src/styles.css', 'public/styles.css');
