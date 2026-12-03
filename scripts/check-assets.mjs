import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
const css=await readFile(new URL('../public/style.css',import.meta.url),'utf8');
assert.ok(!/<(?:!doctype|html|head|body|script)\b/i.test(css),'Stylesheet contains HTML');
const result=await transform(css,{loader:'css',logLevel:'silent'});
assert.equal(result.warnings.length,0,JSON.stringify(result.warnings));
assert.ok(css.includes('.login-screen')&&css.includes('.app-shell'),'Required application styles missing');
console.log('Stylesheet parses cleanly and contains application layouts.');
