# Page Duplicator Workflows

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/server/duplicator-workflow-routes.ts`, `lib/services/duplication.ts`, `lib/services/destination-draft.ts`, `types/duplication.ts`

## Full Copy Workflow

1. User selects source channel, template, source entity, and destination.
2. User may choose a different destination template, but single-page duplication stays in the
   selected channel.
3. Server validates session, plan, and channel access.
4. Source snapshot is fetched from BigCommerce.
5. `--global` regions are removed before any payload building or merge logic.
6. For existing destinations, the route may first read the destination snapshot to:
   - merge incoming content (`merge` or `smart`)
   - capture a restore point before overwrite
7. For new-page mode, the destination page is created before publish.
8. Final regions are published to the destination.
9. Optional SEO copy runs best-effort for `pages/page` only.
10. Result is logged and plan state is updated:
   - free plan increments duplication count and locks the first-used channel
   - paid one-channel plan can materialize its first explicit channel allowlist on first use

## Selective Copy Workflow

1. Pro user selects a destination so the unified destination draft can initialize.
2. Existing-page mode seeds the draft with the current destination content.
3. New-page mode seeds empty destination regions and lets the source panel stage content into them.
4. Source snapshots and destination snapshots are normalized into draft items by
   `destination-draft.ts`.
5. User stages widgets or layouts from the source snapshot with drag/drop, checkboxes, or the
   source-panel `Copy All` shortcut.
6. `Copy All` is client-side only: it seeds any missing top-level source widgets/layouts into the
   destination draft without publishing.
7. `Save` sends `finalRegions` from the current destination draft.
8. Server treats `finalRegions` as the authoritative final payload and skips merge logic.

## Rearrange Workflow

1. Pro user selects one page.
2. The destination draft is seeded from that same page's current snapshot.
3. The user reorders widgets/layouts within or across regions.
4. Save posts the page back through the same duplication route, using identical source and
   destination identifiers with `mode: 'selective'`.

## Multi-Page Workflow

1. Plus user selects one source page and one destination template.
2. Destination page ids are collected into a list.
3. The client loops over destinations and calls the same duplication route once per page.
4. Progress is tracked client-side; partial failure is allowed and surfaced per destination.

## Merge Strategies

### Overwrite

- Publish the final assembled regions exactly as provided.

### Merge

- Read the current destination snapshot.
- For matching regions, append incoming children after existing children.
- Add new regions that do not yet exist.

### Smart

- Read the current destination snapshot.
- For matching regions, remove existing children whose template/layout UUID matches an incoming
  child, then append the incoming child.
- Keep unmatched destination content intact.

## Restore Workflow

1. Before a copy to an existing page, the route captures the destination snapshot.
2. The snapshot is stored as `RestorePoint` if the serialized payload is within the size cap.
3. Starter+ users can list restore points by channel.
4. Restoring republishes the saved regions back to the original page and logs the action.

## Destination Modes

### Existing Page

- Destination entity must be selected before copy actions are enabled.
- The server captures a restore point before publish.
- Pro mode loads the destination snapshot directly into the editable draft.

### New Page

- User supplies page name, URL, and visibility.
- Server creates the page first, then publishes the content to the new entity.
- New-page mode does not create restore points because nothing existed yet.

## Template And Entity Rules

- Source and destination template files may differ.
- `pages/home` and `pages/contact-us` do not require an entity ID.
- `pages/page`, `pages/category`, `pages/product`, `pages/brand`, and `pages/blog-post` require
  entity selection.
- Multi-page destinations exclude singleton templates because they have no entity id.
