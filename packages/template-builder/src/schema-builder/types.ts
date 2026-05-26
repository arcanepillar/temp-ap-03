/**
 * @module schema-builder/types
 * Type definitions for the BC widget schema builder's internal state.
 *
 * The builder maintains schema as `BuilderSchemaItem[]` (tabs, arrays, hidden entries).
 * This internal representation includes `_id` keys for React list rendering and
 * `elementControls` extracted from the BC `typeMeta.controls` nesting — which is
 * too awkward to edit directly and is therefore unpacked on parse and repacked on export.
 *
 * `toBcSchema` / `fromBcSchema` (in `utils.ts`) convert between this builder state
 * and the raw BC widget JSON schema that the BigCommerce Widgets API accepts.
 */

/** All BC widget field types supported by the schema builder. */
export type FieldType =
    | 'alignment'
    | 'color'
    | 'boolean'
    | 'boxModel'
    | 'code'
    | 'element'
    | 'imageManager'
    | 'input'
    | 'number'
    | 'productId'
    | 'productImage'
    | 'range'
    | 'regexInput'
    | 'select'
    | 'text'
    | 'typography'
    | 'visibility';

/** A JSON-serialisable value — used for schema field `default` values and `typeMeta`. */
export type JsonValue =
    | string
    | number
    | boolean
    | null
    | JsonValue[]
    | { [key: string]: JsonValue };

export interface SelectOption {
    label: string;
    value: string;
}

export interface BuilderElementControls {
    visibility?: {
        default: 'show' | 'hide';
        extra?: Record<string, JsonValue>;
    };
    advanced?: {
        label?: string;
        settings: BuilderField[];
        extra?: Record<string, JsonValue>;
    };
    extra?: Record<string, JsonValue>;
}

/**
 * A single field in a BC widget schema section.
 *
 * `_id` is an internal UUID used for React list keys and drag-and-drop; it is
 * NOT included in the exported BC schema. `id` is the Handlebars variable name
 * (e.g. `{{id}}`) and must be a valid JS identifier.
 *
 * `elementControls` is an unpacked representation of the BC `element` type's
 * `typeMeta.controls` nesting — see `parseElementTypeMeta` in `utils.ts`.
 */
export interface BuilderField {
    _id: string;           // internal key for React / DnD
    type: FieldType;
    id: string;            // Handlebars variable name
    label: string;
    default?: JsonValue;
    typeMeta?: Record<string, JsonValue | SelectOption[] | undefined>;
    conditional?: Record<string, JsonValue | undefined>;
    elementControls?: BuilderElementControls;
}

export interface BuilderSection {
    _id: string;
    label: string;
    settings: BuilderField[];
}

export interface BuilderTab {
    _id: string;
    type: 'tab';
    label: string;
    sections: BuilderSection[];
}

export interface BuilderArray {
    _id: string;
    type: 'array';
    label: string;
    id: string;
    defaultCount: number;
    entryLabel: string;
    thumbnail?: JsonValue;
    schema: BuilderTab[];
}

export interface BuilderHiddenSetting {
    _id: string;
    id: string;
    default?: JsonValue;
    defaultMode?: 'string' | 'json';
}

export interface BuilderHidden {
    _id: string;
    type: 'hidden';
    settings: BuilderHiddenSetting[];
}

export type BuilderSchemaItem = BuilderTab | BuilderArray | BuilderHidden;

export interface FieldTypeInfo {
    type: FieldType;
    label: string;
}

/** All available field types with display labels, ordered alphabetically for the field picker UI. */
export const FIELD_TYPES: FieldTypeInfo[] = [
    { type: 'alignment',    label: 'Alignment'        },
    { type: 'boolean',      label: 'Boolean'          },
    { type: 'boxModel',     label: 'Box Model'        },
    { type: 'code',         label: 'Code'             },
    { type: 'color',        label: 'Color'            },
    { type: 'element',      label: 'Element Settings' },
    { type: 'imageManager', label: 'Image Manager'    },
    { type: 'input',        label: 'Input'            },
    { type: 'number',       label: 'Number'           },
    { type: 'productId',    label: 'Product ID'       },
    { type: 'productImage', label: 'Product Image'    },
    { type: 'range',        label: 'Range / Slider'   },
    { type: 'regexInput',   label: 'Regex Input'      },
    { type: 'select',       label: 'Select'           },
    { type: 'text',         label: 'Text'             },
    { type: 'typography',   label: 'Typography'       },
    { type: 'visibility',   label: 'Visibility'       },
];

/**
 * Sensible default values for each field type.
 *
 * Used when a new field is added in the schema builder to pre-populate the
 * `default` property. These values are included in the exported BC schema and
 * must be valid for the corresponding BC field type.
 */
export const DEFAULT_VALUES: Record<FieldType, BuilderField['default']> = {
    alignment:    { horizontal: 'center', vertical: 'middle' },
    boolean:      false,
    boxModel:     {
        top: { value: '0', type: 'px' },
        right: { value: '0', type: 'px' },
        bottom: { value: '0', type: 'px' },
        left: { value: '0', type: 'px' },
    },
    code:         '',
    color:        '#000000',
    element:      null,
    imageManager: null,
    input:        '',
    number:       0,
    productId:    null,
    productImage: null,
    range:        50,
    regexInput:   '',
    select:       '',
    text:         '',
    typography:   'default',
    visibility:   'show',
};
