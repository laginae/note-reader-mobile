const path = require('node:path');
const local = require('../package.json').dependencies['@laginae/note-reader-core'] === 'file:../note-reader-core';
if (local) {
  require(path.resolve(__dirname,'../../note-reader-core/scripts/check-local-core.cjs')).checkLocalCore(path.resolve(__dirname,'..'));
}
const {buildSync}=require('esbuild');
const resources=require('./ocr-resources.cjs')(process.cwd(),path.resolve('dist/ocr-assets/resources.json'));
buildSync({
  entryPoints: ['src/main.js'], bundle: true, external: ['obsidian','@codemirror/state','@codemirror/view'],
  platform: 'browser', format: 'cjs', target: 'es2020', charset: 'utf8', outfile: 'main.js', logLevel: 'warning',
  dropLabels: ['COZY_TEST'], define: {
    __COZY_OCR_HASH__: JSON.stringify(resources.sha256),
    __COZY_OCR_TAG__: local ? JSON.stringify('3.2.0') : 'undefined',
  }
});
console.log(`Optional OCR resource pack: ${resources.bytes} bytes; excluded from main.js.`);
