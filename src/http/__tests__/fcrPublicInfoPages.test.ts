import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const publicRoot = fileURLToPath(new URL('../../../public/', import.meta.url));
const read = (path: string) => readFileSync(join(publicRoot, path), 'utf8');
const routes = ['about', 'services', 'faq', 'support', 'delivery'] as const;

describe('FCR public information pages', () => {
  it.each(routes)('makes /%s.html a distinct accessible, canonical static page', (route) => {
    const html = read(`${route}.html`);
    expect(html).toContain('<main id="main">');
    expect(html).toContain('<nav aria-label="Information pages">');
    expect(html).toContain(`https://www.foundercontrolroom.org/${route}.html`);
    expect(html).toContain('/assets/fcr-information.css');
    if (route === 'support') {
      expect(html.match(/<form\b/gi)).toHaveLength(1);
      expect(html).toMatch(/<form class="fcr-help-compose" hidden>/);
      expect(html).not.toMatch(/<form[^>]*\b(?:action|method)=/i);
      expect(html).toContain('/assets/fcr-help-assistant.js');
    } else {
      expect(html).not.toMatch(/<form\b/i);
    }
  });

  it.each(routes)('keeps redirected /%s navigation in Pages assets', async (route) => {
    const worker = new Function(read('_worker.js').replace('export default', 'return'))();
    const visited: string[] = [];
    const env = {
      ASSETS: { fetch: async (request: Request) => {
        const path = new URL(request.url).pathname;
        visited.push(path);
        return path.endsWith('.html')
          ? Response.redirect(`https://foundercontrolroom.org/${route}`, 308)
          : new Response(read(`${route}.html`));
      } },
      FCR_API: { fetch: () => { throw new Error('information navigation reached API'); } },
    };
    const redirect = await worker.fetch(new Request(`https://foundercontrolroom.org/${route}.html`), env, {});
    expect(redirect.status).toBe(308);
    const page = await worker.fetch(new Request(redirect.headers.get('location')!), env, {});
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<main id="main">');
    expect(visited).toEqual([`/${route}.html`, `/${route}`]);
  });

  it('links to every public information page from the home footer', () => {
    const home = read('index.html');
    expect(home).toContain('.foot nav { display: flex; flex-wrap: wrap; gap: .5rem 1rem; }');
    for (const route of routes) {
      expect(home).toContain(`href="/${route}.html"`);
    }
  });

  it('lists every public information page in the sitemap', () => {
    const sitemap = read('sitemap.xml');
    for (const route of routes) {
      expect(sitemap).toContain(`https://www.foundercontrolroom.org/${route}.html`);
    }
  });

  it('keeps support in-app and delivery uncertainty explicit', () => {
    for (const page of ['support.html', 'faq.html']) {
      expect(read(page)).toContain('href="/member/#messages"');
      expect(read(page)).not.toMatch(/mailto:/i);
    }
    expect(read('assets/fcr-help-assistant.js')).not.toMatch(/\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB)\b/);
    expect(read('delivery.html')).toContain('no universal promise');
    expect(read('services.html')).toContain('require separate authorization');
  });
});
