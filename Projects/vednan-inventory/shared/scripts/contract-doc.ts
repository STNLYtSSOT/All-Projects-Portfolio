/** Writes docs/api-contract.md from the contract, so the doc can never drift. Run: npm run docs -w shared */
import { writeFileSync } from 'node:fs';
import { API_PREFIX, contract, type Endpoint } from '../src/index.ts';

const accessText = (a: Endpoint['access']) => (a === 'public' ? 'Public' : a === 'session' ? 'Any signed-in user' : a.map((p) => `\`${p}\``).join(' or '));

const groups = new Map<string, [string, Endpoint][]>();
for (const [name, e] of Object.entries(contract) as [string, Endpoint][]) {
  const g = e.path.split('/')[1] ?? '';
  groups.set(g, [...(groups.get(g) ?? []), [name, e]]);
}

let md = `# API contract\n\nGenerated from \`shared/src/contract.ts\` by \`npm run docs -w shared\`. Do not edit by hand.\n\n`;
md += `All routes are under \`${API_PREFIX}\`. Lists take \`?page&limit&q&from&to&sort\` and return \`{ data, page, limit, total }\`. Errors return \`{ error: { code, message, fields? } }\`. Money is a decimal string in GH₵ ("1250.50").\n\n`;
md += `${Object.keys(contract).length} endpoints.\n`;
for (const [g, list] of groups) {
  md += `\n## /${g}\n\n| Name | Method | Path | Who | What |\n| --- | --- | --- | --- | --- |\n`;
  for (const [name, e] of list) md += `| \`${name}\` | ${e.method} | \`${e.path}\` | ${accessText(e.access)} | ${e.summary} |\n`;
}
writeFileSync(new URL('../../docs/api-contract.md', import.meta.url), md);
console.log(`Wrote ${Object.keys(contract).length} endpoints`);
