# Documentation

User-facing documentation for Arcane & Pillar apps. Written for BigCommerce merchants.

## Structure

```
content/docs/
  duplicator/
    getting-started.md
    features/
      duplicate-page.md
      duplicate-widget.md
      ...
  widgets/
    getting-started.md
    features/
      ...
```

## Purpose

- **Getting started guides** — installation, first-time setup, BigCommerce App Store install
- **Feature docs** — how to use each feature, with screenshots (reference media in CMS)
- **Troubleshooting** — common issues and solutions

## Notes

- Written for merchants — no code, no developer jargon.
- These files are the source of truth for the CMS `docs` collection.
- Two options for the editorial workflow:
  - **CMS-first**: create/edit docs in Payload admin UI directly
  - **File-first**: write markdown here, import into CMS on deploy
  - Default: CMS-first. Use this folder when file-based editing is preferred.
- Internal AI memory and developer notes go in `apps/[app]/docs/`, not here.
