# Removed Features

Features that were built, shipped, and intentionally removed. Documented so future decisions
have context — not as a backlog.

---

## Compare (removed 2026-05-26)

**What it was:** A side-by-side page comparison tool. Merchants selected two pages (template +
entity on each side) and saw a region-level diff. A "Copy A → B" button applied the left page's
full layout onto the right page.

**Why it was removed:** The diff was shallow — it compared widget *counts* per region, not widget
identity or content. Two pages with completely different widgets would show as "identical" if the
counts matched. The comparison was misleading rather than useful.

**Why the copy action wasn't worth keeping separately:** `ComparePage` called `useDuplicate` with
`mode: 'full', mergeStrategy: 'overwrite'` — exactly what the Duplicate tab already does. No
unique logic.

**What was deleted:**
- `src/client/components/compare/compare-page.tsx`
- `src/client/components/compare/diff-view.tsx`
- `/compare` route and nav entry in `App.tsx` and `app-nav.tsx`
- Compare feature card in `feature-home.tsx`

**If this is ever revisited:** The meaningful version would diff widget UUIDs or content hashes
per region, not counts. The snapshot data already contains full widget trees (`FilteredSnapshot`),
so the data is there — the `computeDiff` function in the deleted `diff-view.tsx` just didn't use
it. The Copy action should stay in the Duplicate tab rather than be re-introduced here.
