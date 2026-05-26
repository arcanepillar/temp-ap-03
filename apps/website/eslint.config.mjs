import { nextjsConfig } from "@arcane/eslint-config/nextjs";

export default nextjsConfig({
  ignores: [".open-next/**", "cloudflare-env.d.ts"],
});
