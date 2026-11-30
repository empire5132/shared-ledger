import { readFile } from 'node:fs/promises';
export async function renderPage(name) {
  let html = await readFile(new URL('../public/' + name, import.meta.url), 'utf8');
  const includes = [...html.matchAll(/<!-- include:([a-z-]+) -->/g)];
  for (const [marker, partial] of includes) {
    const content = await readFile(new URL(`../public/partials/${partial}.html`, import.meta.url), 'utf8');
    html = html.replace(marker, content.trim());
  }
  return html;
}
