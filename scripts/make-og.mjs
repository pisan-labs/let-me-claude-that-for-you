// Renders scripts/og-card.html to public/og.png (1200x630), the link-preview image.
// Run after changing the card: node scripts/make-og.mjs
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const card = fileURLToPath(new URL('./og-card.html', import.meta.url));
const out = fileURLToPath(new URL('../public/og.png', import.meta.url));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`file://${card}`);
await page.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
