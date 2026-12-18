// Valida PDF em um processo Node puro (independente do transformador do vitest).
const fs = require('node:fs');
const pdfParse = require('pdf-parse/lib/pdf-parse.js');
pdfParse(fs.readFileSync(process.argv[2])).then(
  (r) => process.stdout.write(JSON.stringify({ text: r.text, numpages: r.numpages })),
  (e) => { process.stderr.write(String(e && e.message)); process.exit(1); },
);
