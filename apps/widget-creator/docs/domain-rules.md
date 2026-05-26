# Domain Rules

- BigCommerce only. Do not add generic commerce or Shopify behavior.
- BigCommerce access tokens stay server-side and encrypted at rest.
- Billing, entitlement, auth, and webhook checks happen server-side.
- Current published template content is loaded from BigCommerce by UUID.
- Local history snapshots are a plan feature, not the canonical template store.
- The same editor is available in all plans.
- Free plan allows one published widget on one channel.
- Paid plans use the first channel at full price and additional channels at 50%.
- Placements can only reference merchant-owned widget templates in this app.
- Uninstall deletes store-scoped widget rows and revokes token data, while preserving billing
  history needed for audit/debugging.
