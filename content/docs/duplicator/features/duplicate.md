# Page Duplicator — Duplicating a Page

The **Duplicate** workflow is the core feature of Page Duplicator. It copies all the widgets and content from a source page to a destination page.

---

## How to duplicate a page

1. Open Page Duplicator and click **Duplicate** on the home screen.
2. Select the **source page** — the page whose content you want to copy from.
3. Select the **destination page** — either an existing page or a new page you create on the spot.
4. Choose a **merge strategy** (see below).
5. Optionally enable **Copy SEO fields** to copy the page title, meta description, and search keywords (Pro plan, `pages/page` template only).
6. Review the snapshot of the source content, then click **Duplicate**.

---

## Merge strategies

When copying content into an existing destination page, you choose how to handle any content that already exists there.

| Strategy | What it does |
|----------|-------------|
| **Overwrite** | Replaces all content in the destination with the source content |
| **Append** | Adds source widgets to the destination without removing anything |
| **Smart** | Merges by widget identity — updates existing widgets, adds new ones, leaves unmatched ones in place |

For a blank destination page, all three strategies produce the same result.

---

## Creating a new destination page

If you want to create a brand-new page as the copy target:

1. In the destination page field, click **Create new page**.
2. Enter a page name and URL.
3. Choose whether the page should be visible immediately.
4. Continue with the duplication as normal.

---

## Global regions

BigCommerce templates include `--global` regions that are shared across all pages using the same template. Page Duplicator filters these out automatically so you don't accidentally overwrite your global header or footer widgets.

---

## After duplication

Once a duplication completes:
- The result is logged to your **History** (Starter plan and above).
- A restore point is saved automatically so you can roll back if needed (Starter plan and above).

---

## Plan limits

Free plan merchants are limited to **5 total duplications** across the lifetime of their account and are locked to a single channel. Upgrade to Starter or above to remove these limits.
