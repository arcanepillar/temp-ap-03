import { expect, test, type Page } from '@playwright/test';
import { listBrowserCertifiedCanvasEditorPluginIds } from '@arcane/canvas-editor';
import { Buffer } from 'node:buffer';

const browserCertifiedOptionalPlugins = listBrowserCertifiedCanvasEditorPluginIds();

type E2eComponent = {
  getAttributes(): Record<string, string>;
  getStyle(): Record<string, string>;
  toHTML(): string;
};

type E2eEditor = {
  Components: {
    getWrapper(): { append(markup: string): E2eComponent | E2eComponent[] } | null;
  };
  getCss(): string;
  getSelected(): E2eComponent | null;
  select(component: E2eComponent): void;
};

async function appendAndSelectComponent(page: Page, markup: string) {
  await page.evaluate((componentMarkup) => {
    const editor = (window as Window & { __canvasV2Editor?: E2eEditor }).__canvasV2Editor;
    if (!editor) throw new Error('Canvas V2 test editor hook was not exposed.');
    const appended = editor.Components.getWrapper()?.append(componentMarkup);
    const component = Array.isArray(appended) ? appended[0] : appended;
    if (!component) throw new Error('Failed to append test component.');
    editor.select(component);
  }, markup);
}

async function selectedComponentSnapshot(page: Page) {
  return page.evaluate(() => {
    const editor = (window as Window & { __canvasV2Editor?: E2eEditor }).__canvasV2Editor;
    const selected = editor?.getSelected();
    if (!selected) throw new Error('No selected Canvas component.');
    return {
      attributes: selected.getAttributes(),
      css: editor?.getCss() ?? '',
      html: selected.toHTML(),
      styles: selected.getStyle(),
    };
  });
}

/** Captures browser-side failures so editor boot timeouts include useful context. */
function captureBrowserErrors(page: Page): string[] {
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });
  page.on('requestfailed', (request) => {
    browserErrors.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? 'failed'}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) browserErrors.push(`${response.status()} ${response.url()}`);
  });
  return browserErrors;
}

/** Waits for GrapesJS and reports the current shell state when it never boots. */
async function expectEditorReady(page: Page, browserErrors: string[] = []) {
  try {
    await expect(page.locator('.gjs-cv-canvas')).toBeVisible({ timeout: 30_000 });
  } catch (error) {
    const bodyText = await page.locator('body').innerText().catch(() => '<body unavailable>');
    throw new Error([
      error instanceof Error ? error.message : String(error),
      `Current URL: ${page.url()}`,
      `Browser errors: ${browserErrors.length ? browserErrors.join('\n') : '<none>'}`,
      `Visible body text:\n${bodyText}`,
    ].join('\n\n'));
  }
}

/**
 * Browser-level app shell smoke test. It deliberately stays on fixture data so
 * CI can run it without BigCommerce, R2, or billing credentials.
 */
test('opens target picker, billing, and settings in a browser', async ({ page }) => {
  const browserErrors = captureBrowserErrors(page);

  await page.goto('/');

  await expect(page.getByText('Canvas', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'BigCommerce Content' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'About Us' })).toBeVisible();
  await expect(page.locator('.target-group > header').filter({ hasText: 'Products' })).toBeVisible();
  await expect(page.locator('.target-group > header').filter({ hasText: 'Widgets' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Pages\s+1/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Products\s+1/ })).toBeVisible();
  await expect(page.getByText('content page 0/5')).toBeVisible();
  await expect(page.getByText('Fixture mode is active')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('button', { name: 'About Us' })).toBeVisible();

  await page.getByRole('button', { name: /Products\s+1/ }).click();
  await expect(page.getByRole('button', { name: 'Sample Product' })).toBeVisible();
  await expect(page.getByText('Storewide field')).toBeVisible();
  await page.getByRole('button', { name: /Products\s+1/ }).click();
  await expect(page.getByRole('button', { name: 'About Us' })).toBeVisible();

  await page.getByLabel('Canvas sections').getByRole('button', { name: 'Billing' }).click();
  await expect(page.getByText('Starter', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select Plan' }).first()).toBeVisible();

  await page.getByLabel('Canvas sections').getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByText('Theme')).toBeVisible();
  await page.locator('label').filter({ hasText: 'Theme' }).getByRole('combobox').selectOption('dark');
  await expect(page.getByText('BigCommerce Readiness')).toBeVisible();
  await expect(page.getByText('Not ready for full BigCommerce smoke testing.')).toBeVisible();
  await expect(page.getByText('CANVAS_V2_TARGET_ADAPTER is set to bigcommerce')).toBeVisible();
  await expect(page.getByText('Brand Fonts', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Font family' }).fill('Montserrat');
  await page.getByRole('textbox', { name: 'Stylesheet URL' }).fill('https://fonts.googleapis.com/css2?family=Montserrat');
  await page.getByRole('button', { name: 'Add Font' }).click();
  await expect(page.locator('.settings-fonts__list').getByText('Montserrat', { exact: true })).toBeVisible();
  await page.locator('.settings-fonts__list').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('No brand fonts configured.')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh Checks' }).click();
  await page.getByRole('button', { name: 'Save Settings' }).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Targets' }).click();
  await expect.poll(() => browserErrors, { message: 'browser console/page errors' }).toEqual([]);
  await expect(page.getByRole('button', { name: 'About Us' })).toBeVisible();
});

test('initializes the GrapesJS editor shell in a browser', async ({ page }) => {
  const browserErrors = captureBrowserErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page, browserErrors);
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Save & Publish' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.ap-canvas-editor__left')).toBeVisible();
  await expect(page.locator('.ap-canvas-editor__right')).toHaveCount(1);
  const devicePreview = page.getByRole('group', { name: 'Device preview' });
  await expect(devicePreview.getByRole('button', { name: 'Desktop' })).toHaveAttribute('aria-pressed', 'true');
  await devicePreview.getByRole('button', { name: 'Tablet' }).click();
  await expect(devicePreview.getByRole('button', { name: 'Tablet' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Theme: dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Command' }).click();
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.getByPlaceholder('Search commands').fill('media');
  await expect(page.getByRole('dialog', { name: 'Command palette' }).getByText('Panels')).toBeVisible();
  await expect(page.getByText('Show uploaded media assets.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Media' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
  await expect(page.locator('.media-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Command' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save Block' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Replace Image' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save Reusable' })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Styles' })).toBeVisible();
  await expect(page.getByText('Select an element to edit styles.')).toBeVisible();
  await expect(page.getByLabel('Style device scope')).toHaveCount(0);
  await expect(page.getByText('Advanced Styles')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Properties' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Animation' })).toBeVisible();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expect(page.getByText('Select an element to edit common properties.')).toBeVisible();
  await page.getByRole('tab', { name: 'Animation' }).click();
  await expect(page.getByText('Select an element to configure animation.')).toBeVisible();
  await page.getByRole('button', { name: 'Target Settings' }).click();
  await expect(page.locator('.target-settings-panel').getByText('Target Settings')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Page title' })).toHaveValue('About Us');
  await page.getByRole('textbox', { name: 'Meta title' }).fill('About Arcane');
  await page.getByRole('button', { name: 'Save Settings' }).click();
  await expect(page.getByText('Saved target settings.')).toBeVisible();
  await page.getByRole('button', { exact: true, name: 'Blocks' }).click();
  await expect(page.locator('.ap-canvas-editor__native-blocks .gjs-block').first()).toBeVisible();
  await page.getByRole('button', { name: 'Layers' }).click();
  await expect(page.locator('.ap-canvas-editor__layer-tree')).toBeVisible();
  await expect(page.locator('.ap-canvas-editor__layer-select').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move layer up' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move layer down' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide layer' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Duplicate layer' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete layer' }).first()).toBeVisible();
  await expect(page.locator('.ap-canvas-editor .gjs-pn-views-container')).toBeHidden();
});

test('keeps the editor canvas usable on mobile viewports', async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await expect(page.locator('.ap-canvas-editor__canvas')).toBeVisible();
  await expect(page.locator('.ap-canvas-editor__right')).toBeHidden();
  await expect(page.locator('.ap-canvas-editor__drawer')).toHaveCount(0);

  await page.getByRole('button', { name: 'Media' }).click();
  await expect(page.locator('.ap-canvas-editor__drawer')).toBeVisible();
  await expect(page.locator('.media-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save & Publish' })).toBeVisible();
});

test('captures bounded editor visual QA screenshots across viewports', async ({ page }, testInfo) => {
  const viewports = [
    { height: 900, name: 'desktop', width: 1440 },
    { height: 900, name: 'tablet', width: 900 },
    { height: 844, name: 'mobile', width: 390 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize({ height: viewport.height, width: viewport.width });
    await page.goto('/');
    await page.getByRole('button', { name: 'About Us' }).click();
    await expectEditorReady(page);

    if (viewport.name === 'mobile') {
      await page.getByRole('button', { name: 'Media' }).click();
      await expect(page.locator('.media-panel')).toBeVisible();
    } else {
      await expect(page.locator('.ap-canvas-editor__right')).toBeVisible();
    }

    const screenshot = await page.screenshot({ fullPage: false });
    await testInfo.attach(`canvas-v2-editor-${viewport.name}.png`, {
      body: screenshot,
      contentType: 'image/png',
    });

    const overflow = await page.evaluate(() => {
      const documentWidth = document.documentElement.scrollWidth;
      const viewportWidth = window.innerWidth;
      return Math.max(0, documentWidth - viewportWidth);
    });
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test('edits and resets Canvas quick style scopes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await appendAndSelectComponent(page, '<section class="style-scope-target">Style scope target</section>');
  const quickStyles = page.locator('.ap-canvas-editor__quick-styles');
  await expect(quickStyles.getByText('Style target')).toBeVisible();
  await expect(quickStyles.getByRole('combobox')).toHaveValue('style-scope-target');

  await quickStyles.locator('label').filter({ hasText: 'Font size' }).getByRole('textbox').fill('32px');
  await quickStyles.locator('label').filter({ hasText: 'Width' }).getByRole('textbox').fill('80%');
  await expect(quickStyles.getByText('Base styles · 2')).toBeVisible();
  let selected = await selectedComponentSnapshot(page);
  expect(selected.css).toContain('.style-scope-target');
  expect(selected.css).toContain('font-size:32px');
  expect(selected.css).toContain('width:80%');
  expect(selected.styles['font-size']).toBeUndefined();

  await quickStyles.getByRole('button', { name: /Tablet/ }).click();
  await quickStyles.locator('label').filter({ hasText: 'Width' }).getByRole('textbox').fill('60%');
  await expect(quickStyles.getByText('Tablet overrides · 1')).toBeVisible();
  selected = await selectedComponentSnapshot(page);
  expect(selected.attributes['data-ap-style-tablet']).toBeUndefined();
  expect(selected.css).toContain('@media (min-width: 481px) and (max-width: 992px)');
  expect(selected.css).toContain('.style-scope-target');
  expect(selected.css).toContain('width:60%');

  await quickStyles.getByRole('button', { name: 'Reset Scope' }).click();
  await expect(quickStyles.getByText('Tablet overrides · 0')).toBeVisible();
  selected = await selectedComponentSnapshot(page);
  expect(selected.attributes['data-ap-style-tablet']).toBeUndefined();
  expect(selected.css).not.toContain('width:60%');

  await quickStyles.getByRole('button', { name: /Base/ }).click();
  await quickStyles.getByRole('button', { name: 'Reset Scope' }).click();
  await expect(quickStyles.getByText('Base styles · 0')).toBeVisible();
  selected = await selectedComponentSnapshot(page);
  expect(selected.css).not.toContain('font-size:32px');
  expect(selected.css).not.toContain('width:80%');

  await appendAndSelectComponent(page, '<section id="auto-class-target">Auto class target</section>');
  await expect(quickStyles.getByText('Add a class before creating styles.')).toBeVisible();
  await quickStyles.getByRole('button', { name: 'Create Class' }).click();
  await expect(quickStyles.getByRole('combobox')).toHaveValue('auto-class-target');
  selected = await selectedComponentSnapshot(page);
  expect(selected.html).toContain('auto-class-target');
});

test('edits classes and handles wrapper selection without crashing', async ({ page }) => {
  const browserErrors = captureBrowserErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page, browserErrors);

  await appendAndSelectComponent(page, '<section id="class-target">Class target</section>');
  await page.getByRole('tab', { name: 'Properties' }).click();
  await page.getByPlaceholder('hero-section').fill('promo hero');
  await page.locator('.ap-canvas-editor__class-add').getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('button', { name: '.promo-hero' })).toBeVisible();
  let selected = await selectedComponentSnapshot(page);
  expect(selected.html).toContain('promo-hero');

  await page.getByRole('button', { name: '.promo-hero' }).click();
  await expect(page.getByText('No classes on this element.')).toBeVisible();
  selected = await selectedComponentSnapshot(page);
  expect(selected.html).not.toContain('promo-hero');

  await page.evaluate(() => {
    const editor = (window as Window & { __canvasV2Editor?: E2eEditor }).__canvasV2Editor;
    const wrapper = editor?.Components.getWrapper();
    if (!editor || !wrapper) throw new Error('Editor wrapper unavailable.');
    editor.select(wrapper as unknown as E2eComponent);
  });
  await expect(page.locator('.ap-canvas-editor__selection')).toContainText('Selected');
  await expect.poll(() => browserErrors, { message: 'wrapper selection browser errors' }).toEqual([]);
});

for (const pluginId of browserCertifiedOptionalPlugins) {
  test(`initializes the editor with optional plugin ${pluginId}`, async ({ page }) => {
    const browserErrors = captureBrowserErrors(page);

    await page.addInitScript((selectedPluginId) => {
      window.localStorage.setItem('canvas:v2:optional-plugin-ids', selectedPluginId);
    }, pluginId);
    await page.goto('/');
    await page.getByRole('button', { name: 'About Us' }).click();

    await expectEditorReady(page, browserErrors);
    await expect(page.getByRole('button', { name: 'Save & Publish' })).toBeVisible();
    await expect.poll(() => browserErrors, { message: `${pluginId} browser errors` }).toEqual([]);
  });
}


test('saves draft, publishes, reloads, and returns to target picker', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const response = await fetch('/api/custom-blocks', {
      body: JSON.stringify({
        name: 'E2E Saved Block',
        payload: {
          css: '.e2e-saved-block{}',
          html: '<section class="e2e-saved-block">Saved block</section>',
          projectData: { type: 'section' },
        },
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    if (!response.ok) throw new Error(`Saved block seed failed with HTTP ${response.status}`);
  });
  await page.reload();

  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();

  await page.getByTitle('My Blocks').click();
  await expect(page.getByText('Saved blocks are copied into the target when inserted.')).toBeVisible();
  await expect(page.locator('.my-blocks-panel').getByText('E2E Saved Block')).toBeVisible();
  await page.locator('.my-blocks-panel').getByRole('button', { name: 'Insert' }).click();
  await expect(page.getByText('Inserted block: E2E Saved Block')).toBeVisible();
  await page.locator('.my-blocks-panel').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Deleted block: E2E Saved Block')).toBeVisible();
  await expect(page.locator('.my-blocks-panel').getByText('E2E Saved Block')).toBeHidden();

  await page.getByRole('button', { name: 'Save & Publish' }).click();
  await expect(page.getByText('Saved and published.')).toBeVisible();
  await expect(page.getByTitle('Latest publish quality score')).toBeVisible();
  await page.getByTitle('Latest publish quality score').click();
  await expect(page.getByText('Excellent')).toBeVisible();
  await expect(page.getByText('0 errors')).toBeVisible();
  await expect(page.getByText('Current Output')).toBeVisible();
  await expect(page.getByText('No current quality issues detected.')).toBeVisible();

  await page.getByTitle('History').click();
  await expect(page.getByText('Revision 1')).toBeVisible();
  await page.locator('.history-panel__item').filter({ hasText: 'Revision 1' }).click();
  await expect(page.locator('.history-panel__preview')).toBeVisible();
  await expect(page.locator('.history-panel__preview iframe')).toBeVisible();
  await page.getByRole('button', { name: 'Apply Version' }).click();
  await expect(page.getByText('Loaded revision 1 as draft.')).toBeVisible();

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByText('Reloaded from published version.')).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'BigCommerce Content' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'About Us' })).toBeVisible();
  await expect(page.locator('.target-row').filter({ hasText: 'About Us' }).locator('.target-row__status')).toHaveText('published');
});

test('uploads, inserts, and deletes media from the editor panel', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await page.getByTitle('Media').click();
  await expect(page.getByText('No media yet.')).toBeVisible();
  await expect(page.getByText('Choose an asset to insert it into the selected element or canvas.')).toBeVisible();

  await page.locator('.media-panel input[type="file"]').setInputFiles({
    buffer: Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x04, 0x00, 0x00, 0x00, 0xb5, 0x1c, 0x0c,
      0x02, 0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41,
      0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00,
      0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
      0xae, 0x42, 0x60, 0x82,
    ]),
    mimeType: 'image/png',
    name: 'canvas-e2e.png',
  });

  await expect(page.getByText('Added media: canvas-e2e.png')).toBeVisible();
  await expect(page.locator('.media-panel').getByText('canvas-e2e.png', { exact: true })).toBeVisible();
  const originalMediaRow = page.locator('.media-panel__item').filter({ hasText: 'canvas-e2e.png' });
  await expect(originalMediaRow.getByRole('button', { name: '1200w' })).toBeVisible();
  await expect(originalMediaRow.getByRole('button', { name: 'Square' })).toBeVisible();
  await originalMediaRow.getByRole('button', { name: '1200w' }).click();
  await expect(page.getByText('Created edited image: canvas-e2e-1200w.webp')).toBeVisible();
  await expect(page.locator('.media-panel').getByText('canvas-e2e-1200w.webp', { exact: true })).toBeVisible();
  await originalMediaRow.getByRole('button', { name: 'Square' }).click();
  await expect(page.getByText('Created edited image: canvas-e2e-square.webp')).toBeVisible();
  await expect(page.locator('.media-panel').getByText('canvas-e2e-square.webp', { exact: true })).toBeVisible();

  await originalMediaRow.getByRole('button', { name: 'Use' }).click();
  await expect(page.getByText('Inserted media: canvas-e2e.png')).toBeVisible();
  await expect(page.locator('.media-panel')).toHaveCount(0);

  await page.getByTitle('Media').click();
  await expect(originalMediaRow).toHaveAttribute('draggable', 'true');

  await originalMediaRow.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Deleted media: canvas-e2e.png')).toBeVisible();
  await expect(page.locator('.media-panel').getByText('canvas-e2e.png', { exact: true })).toBeHidden();
});

test('applies catalog binding output to a selected link component', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await appendAndSelectComponent(page, '<a id="binding-link" href="#">Placeholder</a>');
  await expect(page.getByRole('button', { name: 'Save Reusable' })).toBeEnabled();

  await page.getByRole('tab', { name: 'Properties' }).click();
  const propertySelects = page.locator('.ap-canvas-editor__properties-panel select');
  await propertySelects.nth(0).selectOption('product');
  await propertySelects.nth(1).selectOption({ label: 'Sample Product' });
  await expect(page.getByText('/sample-product/')).toBeVisible();

  const selected = await selectedComponentSnapshot(page);
  expect(selected.attributes).toMatchObject({
    'data-ap-binding-kind': 'product',
    'data-ap-binding-label': 'Sample Product',
    'data-ap-binding-ref': '205',
    'data-ap-binding-url': '/sample-product/',
    href: '/sample-product/',
  });
  expect(selected.html).toContain('Sample Product');
});

test('replaces a selected image from the media panel', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'About Us' }).click();
  await expectEditorReady(page);

  await appendAndSelectComponent(page, '<img id="replace-img" src="/old.png" alt="Old image">');
  await expect(page.getByRole('button', { name: 'Replace Image' })).toBeEnabled();
  await page.getByRole('button', { name: 'Replace Image' }).click();
  await expect(page.getByText('Choose an asset to replace the selected image.')).toBeVisible();

  await page.locator('.media-panel input[type="file"]').setInputFiles({
    buffer: Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x04, 0x00, 0x00, 0x00, 0xb5, 0x1c, 0x0c,
      0x02, 0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41,
      0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00,
      0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
      0xae, 0x42, 0x60, 0x82,
    ]),
    mimeType: 'image/png',
    name: 'replacement-e2e.png',
  });

  await expect(page.getByText('Added media: replacement-e2e.png')).toBeVisible();
  await page.locator('.media-panel__item').filter({ hasText: 'replacement-e2e.png' }).getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByText('Replaced image: replacement-e2e.png')).toBeVisible();
  await expect(page.locator('.media-panel')).toHaveCount(0);

  const selected = await selectedComponentSnapshot(page);
  expect(selected.attributes.alt).toBe('replacement-e2e.png');
  expect(selected.attributes.src).toContain('replacement-e2e.png');
});

test('publishes a widget target and persists fixture widget mappings', async ({ page }) => {
  await page.goto('/');
  await page.locator('.target-toolbar').getByRole('combobox').selectOption('widget');
  await page.getByRole('button', { name: 'Home Hero Widget' }).click();
  await expectEditorReady(page);

  const publishResponse = page.waitForResponse((response) => (
    response.request().method() === 'POST'
    && response.url().includes('/api/projects/widget/home-hero/publish')
  ));
  await page.getByRole('button', { name: 'Save & Publish' }).click();
  const response = await publishResponse;
  const body = await response.json() as {
    revision: number;
    scopeMode: string;
    targetWrite: {
      scopeMode: string;
      targetKind: string;
      widgetMapping?: {
        configurationUuid: string | null;
        placementUuid: string | null;
        templateUuid: string | null;
      };
    };
  };

  expect(response.ok()).toBe(true);
  expect(body).toMatchObject({
    revision: 1,
    scopeMode: 'channel',
    targetWrite: {
      scopeMode: 'channel',
      targetKind: 'widget',
      widgetMapping: {
        configurationUuid: 'fixture_widget_home-hero',
        placementUuid: 'fixture_placement_home-hero',
        templateUuid: 'fixture_template_home-hero',
      },
    },
  });
  await expect(page.getByText('Saved and published.')).toBeVisible();
});
