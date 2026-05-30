# BigCommerce Widget UI Inputs

Reference for the input types available in a widget template's `schema` array. These control what
the merchant sees in the Page Builder UI when placing or editing a widget.

BC docs: https://developer.bigcommerce.com/docs/storefront/widgets/input-reference

---

## Input Type Quick Reference

| Type | Use for |
|------|---------|
| `text` | Single-line text, labels, headings |
| `input` | Generic text input with optional validation |
| `regex-input` | Text constrained to a regex pattern |
| `number` | Numeric input with min/max/step |
| `range` | Slider (numeric range) |
| `boolean` | On/off toggle — values are the string `"true"` / `"false"` |
| `visibility` | Show/hide toggle — values are the string `"show"` / `"hide"` |
| `color` | Hex color picker |
| `select` | Dropdown with predefined options (defined in `typeMeta.selectOptions`) |
| `alignment` | Fixed left/center/right dropdown — no `typeMeta` needed |
| `box-model` | Margin/padding editor (shorthand or per-side) |
| `typography` | Font family, size, weight, line-height |
| `element-settings` | Visibility and display settings |
| `image-manager` | Image picker from BC media library |
| `product-id` | Product lookup by ID |
| `product-image` | Product image picker |
| `code` | Code/HTML editor block |

---

## Schema Skeleton

Each input in the `schema` array follows this shape:

```json
{
  "type": "<input-type>",
  "label": "Label shown in Page Builder",
  "id": "unique_id_used_as_handlebars_variable",
  "default": "<default value>",
  "typeMeta": { /* type-specific options */ }
}
```

The `id` is used as a Handlebars variable inside the widget HTML — `{{unique_id_used_as_handlebars_variable}}`.

---

## Common Examples

### Text input

```json
{
  "type": "text",
  "label": "Heading",
  "id": "heading_text",
  "default": "Shop Now"
}
```

### Boolean toggle

```json
{
  "type": "boolean",
  "label": "Show border",
  "id": "show_border",
  "default": "true"
}
```

### Visibility toggle

```json
{
  "type": "visibility",
  "label": "Show section",
  "id": "section_visible",
  "default": "show"
}
```

Note: `visibility` values are `"show"` and `"hide"` (strings), not booleans. It does not use `typeMeta`.

### Select dropdown

```json
{
  "type": "select",
  "label": "Alignment",
  "id": "text_align",
  "default": "left",
  "typeMeta": {
    "selectOptions": [
      { "label": "Left", "value": "left" },
      { "label": "Center", "value": "center" },
      { "label": "Right", "value": "right" }
    ]
  }
}
```

### Alignment

```json
{
  "type": "alignment",
  "label": "Content alignment",
  "id": "content_align",
  "default": "left"
}
```

Note: `alignment` is a fixed left/center/right choice — it does NOT use `typeMeta.selectOptions`.
Use `select` with explicit `selectOptions` when you need a custom set of options.

### Color picker

```json
{
  "type": "color",
  "label": "Background color",
  "id": "bg_color",
  "default": "#ffffff"
}
```

### Number with range

```json
{
  "type": "number",
  "label": "Padding (px)",
  "id": "padding",
  "default": "16",
  "typeMeta": {
    "min": 0,
    "max": 100,
    "step": 4
  }
}
```

### Image picker

```json
{
  "type": "image-manager",
  "label": "Hero image",
  "id": "hero_image"
}
```

---

## App UI Control Mapping

The `WidgetConfigEditor` component (`apps/widgets/src/client/components/shared/widget-config-editor.tsx`)
renders visual controls for schema fields. This is the canonical mapping — update it here and in
the component together when adding new type support.

| BC type(s) | Control rendered | Notes |
|---|---|---|
| `boolean` | Toggle switch | Values stored as string `"true"` / `"false"` |
| `visibility` | Toggle switch | Values stored as string `"show"` / `"hide"`. Shown = not `"hide"` |
| `select` | Dropdown | Options from `typeMeta.selectOptions` |
| `alignment` | Dropdown | Fixed options: Left / Center / Right. No `typeMeta` needed |
| `color` | Color swatch + hex text input | Swatch opens native color picker; text allows manual hex entry |
| `range` | Slider + numeric readout | Bounds from `typeMeta.min` / `max` / `step` |
| `number` | Number input | Bounds from `typeMeta.min` / `max` / `step` |
| `box-model` | JSON textarea | Structured object — no simple control; Page Builder handles visually |
| `typography` | JSON textarea | Structured object — no simple control |
| `element-settings` | JSON textarea | Structured object — no simple control |
| `text` / `input` / `regex-input` / `image-manager` / `product-image` / `product-id` / `code` | Text input | All fall back to a plain text input |

### Rules for adding new type support

1. Add the type to this table with the control you chose and the reason.
2. Update `WidgetConfigEditor` in `widget-config-editor.tsx` with a new branch.
3. Update the JSDoc on `WidgetConfigEditor` to list the new type.
4. If the type stores a non-string value (object, array), handle serialisation in `handleComplexChange`.

---

## Integration Notes

- Widget schemas are stored in the app DB (`WidgetTemplate.schema` as JSON) and pushed to BC via the Widgets API when a template is provisioned or updated.
- Schema changes that rename or remove `id` fields break existing placements — merchants lose their saved values. Always add fields; never remove or rename.
- The `default` value is used only when the merchant hasn't explicitly set the field. Always provide sensible defaults.
- Inputs are rendered in Page Builder in the order they appear in the `schema` array.
- BC stores all field values as strings in `widget_configuration`, even booleans and numbers.

## Related Docs

- [widgets-api.md](./widgets-api.md)
