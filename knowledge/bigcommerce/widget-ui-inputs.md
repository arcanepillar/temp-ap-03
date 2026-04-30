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
| `boolean` | On/off toggle |
| `color` | Hex color picker |
| `select` | Dropdown with predefined options |
| `alignment` | Horizontal/vertical alignment picker |
| `box-model` | Margin/padding editor (shorthand or per-side) |
| `typography` | Font family, size, weight, line-height |
| `element-settings` | Visibility and display settings |
| `image-manager` | Image picker from BC media library |
| `product-id` | Product lookup by ID |
| `product-image` | Product image picker |
| `code` | Code/HTML editor block |
| `visibility` | Show/hide toggle with label |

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

## Integration Notes

- Widget schemas are stored in the app DB (`WidgetTemplate.schema` as JSON) and pushed to BC via the Widgets API when a template is provisioned or updated.
- Schema changes that rename or remove `id` fields break existing placements — merchants lose their saved values. Always add fields; never remove or rename.
- The `default` value is used only when the merchant hasn't explicitly set the field. Always provide sensible defaults.
- Inputs are rendered in Page Builder in the order they appear in the `schema` array.

## Related Docs

- [widgets-api.md](./widgets-api.md)
