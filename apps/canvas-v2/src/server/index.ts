/**
 * @module server/index
 * Node entrypoint for the Canvas V2 Hono server.
 */
import 'dotenv/config';
import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 3050);
const hostname = process.env.HOST ?? '0.0.0.0';

serve({ fetch: createApp().fetch, hostname, port }, (info) => {
  console.log(`Canvas V2 listening on http://${info.address}:${info.port}`);
});
