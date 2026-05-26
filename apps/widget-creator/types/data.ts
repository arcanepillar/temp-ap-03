/**
 * @module types/data
 *
 * Generic data types for form state and table row models. These are remnants of the
 * original BigCommerce Next.js sample app scaffolding and are retained for compatibility
 * with the shared `@arcane/bigcommerce-auth` DB interface contract.
 */

/** Generic form data shape for a simple product-like entity. */
export interface FormData {
    description: string;
    isVisible: boolean;
    name: string;
    price: number;
    type: string;
}

/** Compact row shape for generic data table components. */
export interface TableItem {
    id: number;
    name: string;
    price: number;
    stock: number;
}

/** FormData extended with a database `id` for use in list views. */
export interface ListItem extends FormData {
    id: number;
}

/** Simple string key/value record for generic mappings (e.g. query params, metadata). */
export interface StringKeyValue {
    [key: string]: string;
}
