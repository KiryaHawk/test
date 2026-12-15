import { writeFile } from 'node:fs/promises';
import { workbookDemo } from '../wfm-node/workbook-demo.mjs';

await writeFile(
  new URL('../docs/Ritm-Demo.json', import.meta.url),
  JSON.stringify(await workbookDemo()) + '\n',
);
