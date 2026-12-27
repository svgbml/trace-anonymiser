// Makes dist/Trace-Anonymiser.html: the whole program in one file that opens with a double click.
// The content security policy makes the browser refuse every network connection.
const fs = require('node:fs');
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">`;
const html = fs.readFileSync('index.html', 'utf8').replace('<!-- CSP -->', csp)
  .replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>\n${fs.readFileSync(f, 'utf8')}</script>`);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/Trace-Anonymiser.html', html);
