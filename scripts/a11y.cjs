// Accessibility audit (axe, WCAG 2.2 AA) of the main screens. Run `npm run build && npx vite preview --port 4173`, then: node scripts/a11y.cjs <path to a contract PDF>
const { chromium } = require('playwright'); const AxeBuilder = require('@axe-core/playwright').default;
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const scan = async name => { const r = await new AxeBuilder({ page: p }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze(); console.log('==', name, r.violations.length); for (const v of r.violations) console.log(' ', v.id, v.impact, v.nodes.length, '|', v.nodes.slice(0,3).map(n => n.target.join(' ')).join(' ; ')); };
  await p.goto('http://localhost:4173/contraclear/'); await p.waitForTimeout(800); await scan('landing');
  await p.goto('http://localhost:4173/contraclear/?dev'); await p.getByRole('button', { name: 'Skip sign-in (testing)' }).click(); await p.getByText('Drop signed contracts anywhere.').waitFor(); await scan('drop');
  await p.locator('input[type=file]').first().setInputFiles(process.argv[2]); await p.getByRole('button', { name: 'Sort' }).or(p.getByRole('button', { name: /^Open/ })).first().waitFor({ timeout: 60000 }); if (await p.getByRole('button', { name: /^Open/ }).count()) await p.getByRole('button', { name: /^Open/ }).first().click(); await p.waitForTimeout(800); await scan('list');
  await p.getByRole('button', { name: 'Sort' }).click(); await p.waitForTimeout(200); await scan('sort'); await p.keyboard.press('Escape');
  await p.getByRole('tab', { name: 'Timeline' }).or(p.getByRole('button', { name: 'Timeline' })).first().click(); await p.waitForTimeout(300); await scan('timeline');
  await p.getByRole('tab', { name: 'Triggers' }).or(p.getByRole('button', { name: 'Triggers' })).first().click(); await p.waitForTimeout(300); await scan('triggers');
  await p.getByRole('button', { name: /^Account/ }).click(); await p.waitForTimeout(200); await scan('export'); await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await scan('commands'); await p.keyboard.press('Escape');
  await p.locator('.d-bz').first().click(); await p.waitForTimeout(300); await scan('happened dialog'); await p.keyboard.press('Escape');
  await p.locator('.d-tl').first().click({ button: 'right' }); await p.waitForTimeout(200); await scan('right-click menu'); await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'View all text' }).click(); await p.waitForTimeout(1200); await scan('viewer'); await p.keyboard.press('Escape');
  await p.locator('.d-foot').getByRole('button', { name: 'Edit' }).click(); await p.waitForTimeout(1000); await scan('edit'); await b.close(); })().catch(e => { console.error(e.message); process.exit(1); });
