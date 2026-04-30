# Changelogs

Per-app versioned changelogs for Arcane & Pillar products. These are user-facing release notes —
written for merchants, not for developers or AI agents.

## Structure

```
content/changelog/
  duplicator/
    v1.0.0.md
    v1.1.0.md
  widgets/
    v1.0.0.md
```

## Format

Each changelog file covers one release version:

```markdown
# [App Name] v1.2.0 — 2026-05-01

## What's New
- Feature description for merchants

## Improvements
- Improvement description

## Fixes
- Bug fix description
```

## Notes

- Keep language merchant-friendly — no internal code references.
- Link to relevant guide or documentation where helpful.
- Changelogs can be imported into the CMS `Posts` or a dedicated `Changelog` collection
  to display on the website.
- Internal developer notes belong in git commit messages, not here.
