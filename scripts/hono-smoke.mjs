import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APPS = {
  duplicator: {
    appDir: 'apps/duplicator',
    defaultPort: 4330,
    deepLink: '/duplicate',
    label: 'Duplicator',
  },
  widgets: {
    appDir: 'apps/widgets',
    defaultPort: 4331,
    deepLink: '/widgets',
    label: 'Widgets',
  },
  'widget-creator': {
    appDir: 'apps/widget-creator',
    defaultPort: 4332,
    deepLink: '/widgets',
    label: 'Widget Creator',
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const appName = process.argv[2];
const config = APPS[appName];

if (!config) {
  console.error(`Usage: node scripts/hono-smoke.mjs ${Object.keys(APPS).join('|')}`);
  process.exit(2);
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.join(repoRoot, config.appDir);
const port = Number(process.env.HONO_SMOKE_PORT ?? process.env.PORT ?? config.defaultPort);
const baseUrl = process.env.HONO_SMOKE_URL ?? `http://127.0.0.1:${port}`;

const requiredEnvDefaults = {
  AUTH_CALLBACK: `${baseUrl}/api/auth`,
  CLIENT_ID: 'hono-smoke-client',
  CLIENT_SECRET: 'hono-smoke-secret',
  DATABASE_URL: `postgresql://hono:smoke@127.0.0.1:${port + 10000}/hono_smoke`,
  JWT_KEY: 'hono-smoke-jwt-key',
};

const env = {
  ...process.env,
  ...Object.fromEntries(
    Object.entries(requiredEnvDefaults).filter(([key]) => !process.env[key]),
  ),
  PORT: String(port),
};

const output = [];
const remember = (chunk) => {
  output.push(chunk.toString());
  if (output.length > 30) {
    output.shift();
  }
};

const server = spawn(process.execPath, ['dist/server/index.mjs'], {
  cwd: appRoot,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});

server.stdout.on('data', remember);
server.stderr.on('data', remember);

const stopServer = async () => {
  if (server.exitCode !== null || server.signalCode !== null) {
    return;
  }

  server.kill('SIGTERM');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (server.exitCode !== null || server.signalCode !== null) {
      return;
    }
    await sleep(50);
  }
  server.kill('SIGKILL');
};

const fetchWithText = async (url, init) => {
  const response = await fetch(url, init);
  const body = await response.text();
  return { body, response };
};

const waitForServer = async () => {
  let lastError;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(
        `${config.label} server exited before smoke checks.\n${output.join('')}`,
      );
    }

    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.status === 200) {
        return;
      }
      lastError = new Error(`health returned ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    await sleep(250);
  }

  throw new Error(
    `${config.label} server did not become ready: ${lastError?.message ?? 'unknown error'}\n${output.join('')}`,
  );
};

const makeFakeSessionCookie = () => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url');
  return `bc_app_session=e30.${payload}.sig`;
};

try {
  await waitForServer();

  const health = await fetch(`${baseUrl}/api/health`);
  assert(health.status === 200, `health returned ${health.status}`);

  const missingApi = await fetch(`${baseUrl}/api/not-a-real-route`);
  assert(missingApi.status === 404, `missing API returned ${missingApi.status}`);
  assert(
    (missingApi.headers.get('content-type') ?? '').includes('application/json'),
    'missing API did not return JSON',
  );

  const { body: launchHtml, response: launch } = await fetchWithText(
    `${baseUrl}/launch-required`,
    { headers: { accept: 'text/html' } },
  );
  assert(launch.status === 200, `launch-required returned ${launch.status}`);
  assert(launchHtml.includes('/assets/'), 'launch-required shell did not reference Vite assets');

  const { body: shellHtml, response: shell } = await fetchWithText(
    `${baseUrl}${config.deepLink}`,
    {
      headers: {
        accept: 'text/html',
        cookie: makeFakeSessionCookie(),
      },
    },
  );
  assert(shell.status === 200, `${config.deepLink} returned ${shell.status}`);
  assert(
    shellHtml.includes('window.__ARCANE_APP_CONFIG__'),
    `${config.deepLink} shell missed runtime config`,
  );

  const assetPath = shellHtml.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert(assetPath, 'shell did not include a JS asset');

  const asset = await fetch(`${baseUrl}${assetPath}`);
  assert(asset.status === 200, `JS asset returned ${asset.status}`);
  assert(
    (asset.headers.get('cache-control') ?? '').includes('immutable'),
    'JS asset did not use immutable caching',
  );

  const gated = await fetch(`${baseUrl}${config.deepLink}`, {
    headers: { accept: 'text/html' },
    redirect: 'manual',
  });
  assert(gated.status === 302, `missing-session HTML returned ${gated.status}`);
  assert(
    (gated.headers.get('location') ?? '').endsWith('/launch-required'),
    `missing-session HTML redirected to ${gated.headers.get('location')}`,
  );

  const plan = await fetch(`${baseUrl}/api/plan`);
  const planBody = await plan.text();
  assert(plan.status === 401, `missing-session plan returned ${plan.status}: ${planBody}`);

  const webhook = await fetch(`${baseUrl}/api/billing/webhook`, {
    body: '{}',
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  const webhookBody = await webhook.text();
  assert(webhook.status === 400, `invalid webhook returned ${webhook.status}: ${webhookBody}`);

  console.log(`${config.label} Hono smoke passed at ${baseUrl}`);
} catch (error) {
  console.error(`${config.label} Hono smoke failed:`);
  console.error(error);
  if (output.length > 0) {
    console.error('\nServer output:');
    console.error(output.join(''));
  }
  process.exitCode = 1;
} finally {
  await stopServer();
}
