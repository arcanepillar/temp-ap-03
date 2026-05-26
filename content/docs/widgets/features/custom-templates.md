# Widget Templates — Custom Templates (Plus Plan)

Plus plan merchants can build and upload their own widget templates alongside the admin-curated library. Custom templates work the same as library templates once created — you can enable them per channel and create placements with them.

---

## Creating a custom template

1. Go to the **Widgets** tab and scroll to the **My Templates** section.
2. Click **New Template**.
3. Fill in the template details:
   - **Name** — displayed in the template browser.
   - **Description** — a short description shown to you in the editor.
   - **HTML** — the widget markup.
   - **CSS** — scoped styles for the widget (optional).
   - **JS** — client-side script for the widget (optional).
   - **Schema** — controls the fields merchants see when configuring the widget in Page Builder. Use the visual Schema Builder or edit the JSON directly.
4. Click **Upload template** — the template is provisioned to BigCommerce and added to your channel's widget library.

---

## Editing a custom template

1. Find the template in the **My Templates** section.
2. Click **Edit**.
3. Make your changes and click **Save**. This creates a new version of the template in BigCommerce so existing placements are not immediately affected.

---

## Deleting a custom template

1. Open the template card menu.
2. Click **Delete**.
3. Confirm. The template is removed from BigCommerce and from your library.

Deleting a template that has active placements will leave those placements in place but they will no longer update when the template changes.

---

## Schema Builder

The Schema Builder is a visual editor for defining the configuration fields that appear in BigCommerce Page Builder when a merchant configures an instance of your widget.

You can:
- Add text, number, toggle, color, and dropdown input fields.
- Organise fields into tabs and sections.
- Define repeatable array fields for lists of items.

Changes to the schema take effect when you save the template.

---

## Availability

Custom templates are available on the **Plus** plan only. If you are on Free or Starter, the **My Templates** section shows an upgrade prompt.
