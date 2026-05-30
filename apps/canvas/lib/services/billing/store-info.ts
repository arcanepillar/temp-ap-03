import { getStoreBillingIdentity, setStoreMerchantAccountUuid } from '@/lib/db';
import { bigcommerceClient } from '@/lib/auth';

interface BCStoreInformation {
    account_uuid?: string;
}

/**
 * Unified Billing requires the merchant account UUID. The BC OAuth install
 * payload includes it; this helper backfills older installs by fetching from
 * the BC Store Information endpoint.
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
        const err = new Error('Merchant billing identity is unavailable until the store reconnects.') as Error & { status: number };
        err.status = 409;
        throw err;
    }

    const bc = bigcommerceClient(accessToken, storeHash, 'v2');
    const store = await bc.get('/store') as BCStoreInformation;
    const merchantAccountUuid = store.account_uuid;

    if (!merchantAccountUuid) {
        const err = new Error('BigCommerce store information did not include account_uuid.') as Error & { status: number };
        err.status = 502;
        throw err;
    }

    await setStoreMerchantAccountUuid(storeHash, merchantAccountUuid);
    return merchantAccountUuid;
}
