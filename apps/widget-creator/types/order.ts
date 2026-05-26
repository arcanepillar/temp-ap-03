/**
 * @module types/order
 *
 * BC order domain types. These are partial typings of the BC Orders API response —
 * `[key: string]: unknown` index signatures are intentional so additional fields returned
 * by BC don't cause TypeScript errors when the app only needs a subset.
 */

/** BC order billing address. Typed fields cover common usage; additional fields are allowed via index signature. */
export interface BillingAddress {
    // Additional fields exist, type as needed
    [key: string]: unknown;
    first_name: string;
    last_name: string;
    street_1: string;
    street_2: string;
    city: string;
    state: string;
    zip: string;
    country: string;
}

/** BC order shipping address. Same partial-typing pattern as `BillingAddress`. */
export interface ShippingAddress {
    [key: string]: unknown;
    first_name: string;
    last_name: string;
    street_1: string;
    street_2: string;
    city: string;
    state: string;
    zip: string;
    country: string;
}

/** A product line item within a BC order. */
export interface OrderProduct {
    [key: string]: unknown;
    id: number;
    name: string;
    quantity: number;
    order_address_id: number;
}

/** Partial BC order record. Key financial fields are typed; all other BC order fields pass through the index signature. */
export interface Order {
    // Additional fields exist, type as needed
    [key: string]: unknown;
    billing_address: BillingAddress;
    currency_code: string;
    customer_locale: string;
    discount_amount: string;
    id: number;
    items_total: number;
    order_source: string;
    payment_status: string;
    status: string;
    subtotal_ex_tax: string;
    shipping_cost_ex_tax: string;
    total_inc_tax: string;
    total_tax: string;
}

/** Grouped shipping and product data for order detail views. */
export interface ShippingAndProductsInfo {
    shipping_addresses: ShippingAddress[];
    products: OrderProduct[];
}
