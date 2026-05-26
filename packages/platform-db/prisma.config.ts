import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { config } from 'dotenv'
import { defineConfig } from 'prisma/config'

const envPaths = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../apps/platform-api/.env'),
]

for (const path of envPaths) {
  if (existsSync(path)) {
    config({ path, override: false })
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
})
