# Widget Templates — Placements

A **placement** connects a widget template to a specific location on a specific page of your storefront. You control which page, which region of that page, and the order in which multiple widgets appear in the same region.

---

## Creating a placement

1. Go to the **Placements** tab.
2. Click **New Placement**.
3. Fill in the form:
   - **Page template** — the storefront template file the page uses (e.g. `pages/home`, `pages/category`). A dropdown of known regions appears once you enter this.
   - **Region** — the named region on that page where the widget will appear.
   - **Widget template** — the enabled template you want to place there.
   - **Label** — a name to help you identify this placement in the list (optional).
   - **Sort order** — controls the display position within the region (you can also drag-drop later).
4. Click **Save**. The placement is immediately provisioned to BigCommerce.

---

## Reordering placements

Within a region, you can drag and drop placements to change their display order.

1. In the **Placements** tab, find the group of placements for the region you want to adjust.
2. Drag a placement card up or down to the desired position.
3. The order is saved automatically.

---

## Copying a placement to another channel

If your store has multiple channels, you can copy a placement to additional channels without recreating it from scratch.

1. Open the placement card menu (three-dot icon).
2. Click **Copy to channel**.
3. Select the target channel.
4. The placement is provisioned to that channel immediately.

---

## Editing a placement

To update the label, sort order, or override configuration of a placement:

1. Open the placement card menu.
2. Click **Edit**.
3. Make your changes and click **Save**.

---

## Deleting a placement

1. Open the placement card menu.
2. Click **Delete**.
3. Confirm — the placement is removed from BigCommerce and from your placement list.

---

## Active and History views (Starter plan and above)

On Starter and higher plans, you can toggle between **Active** and **History** views in the Placements tab.

- **Active** — placements currently deployed to your storefront.
- **History** — placements that have been deleted or deactivated, kept for reference.

Free plan merchants see only active placements.

---

## Troubleshooting

**My widget doesn't appear on the storefront.**
Make sure the template is enabled for the correct channel and that the page template and region names match exactly what BigCommerce uses for that page.

**The region dropdown is empty.**
The region list is loaded from BigCommerce based on the template file path. Double-check that the template file path is correct and try again.
