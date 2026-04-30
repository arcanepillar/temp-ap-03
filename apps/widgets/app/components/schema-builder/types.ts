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
