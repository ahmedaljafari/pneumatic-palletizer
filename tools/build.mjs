// Bundles the simulation and the PLC sources into one HTML file that also works without a web server.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadSources } from '../sim/load.mjs';

const read = (f) => readFileSync(new URL('../sim/' + f, import.meta.url), 'utf8');
const strip = (js) => js.replace(/^import .*$/gm, '').replace(/^export /gm, '');
// Every module gets its own scope and returns its exports
const module = (file) => {
  const js = read(file);
  const names = [...js.matchAll(/^export (?:function|const) (\w+)/gm)].map((x) => x[1]);
  return `const { ${names.join(', ')} } = (() => {\n${strip(js)}\nreturn { ${names.join(', ')} };\n})();`;
};
const sources = JSON.stringify(loadSources()).replaceAll('<', '\\u003c');
const bundle = `'use strict';\n(() => {\n${['st.mjs', 'machine.mjs', 'render.mjs', 'scene.mjs', 'app.mjs'].map(module).join('\n')}\nwindow.cell = startApp(${sources});\n})();`;
writeFileSync(new URL('../docs/index.html', import.meta.url), read('index.template.html').replace('/*BUNDLE*/', () => bundle));
console.log('docs/index.html written');
