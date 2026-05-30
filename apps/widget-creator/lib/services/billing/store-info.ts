import { getStoreBillingIdentity, setStoreMerchantAccountUuid } from '@/lib/db';
import { createHttpError } from '@/lib/http-core';
import { bigcommerceClient } from '@/lib/auth';

interface BCStoreInformation {
    account_uuid?: string;
}

/**
 * Unified Billing needs the merchant account UUID. BigCommerce's OAuth install payload
 * includes it, and the Store Information endpoint lets us backfill older installs.
 */
export async function ensureMerchantAccountUuid(
    accessToken: string | null | undefined,
    storeHash: string,
): Promise<string> {
    const identity = await getStoreBillingIdentity(storeHash);

    if (identity.merchantAccountUuid) {
        return identity.merchantAccountUuid;
    }

    if (!accessToken) {
        throw createHttpError(409, 'Merchant billing identity is unavailable until the store reconnects.');
    }

    const bc = bigcommerceClient(accessToken, storeHash, 'v2');
    const store = await bc.get('/store') as BCStoreInformation;
    const merchantAccountUuid = store.account_uuid;

    if (!merchantAccountUuid) {
        throw createHttpError(502, 'BigCommerce store information did not include account_uuid.');
    }

    await setStoreMerchantAccountUuid(storeHash, merchantAccountUuid);
    return merchantAccountUuid;
}
