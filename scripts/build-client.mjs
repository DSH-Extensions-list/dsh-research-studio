import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const target = new URL('client.js', root);
const start = '    // BEGIN GENERATED RESEARCH COMPONENTS';
const end = '    // END GENERATED RESEARCH COMPONENTS';
let client = fs.readFileSync(target, 'utf8');
const components = ['client-explorer.js', 'client-research-panels.js', 'client-theme.js'].map(name =>
  fs.readFileSync(new URL('src/' + name, root), 'utf8').split('\n').map(line => line ? '    ' + line : '').join('\n')).join('\n');
const block = `${start}\n${components}\n${end}\n`;
if (client.includes(start)) client = client.slice(0, client.indexOf(start)) + block + client.slice(client.indexOf(end) + end.length + 1);
else client = client.replace('    function Studio() {', block + '    function Studio() {');
fs.writeFileSync(target, client);
