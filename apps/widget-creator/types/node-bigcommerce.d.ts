declare module 'node-bigcommerce' {
    interface BigCommerceConfig {
        accessToken?: string;
        apiUrl?: string;
        apiVersion?: string;
        callback?: string;
        clientId?: string;
        headers?: Record<string, string>;
        logLevel?: string;
        loginUrl?: string;
        responseType?: string;
        secret?: string;
        storeHash?: string;
    }

    export default class BigCommerce {
        constructor(config: BigCommerceConfig);
        authorize(query: Record<string, string | string[]>): Promise<unknown>;
        verifyJWT(signedRequestJwt: string): unknown;
        get(path: string): Promise<unknown>;
        post(path: string, body?: unknown): Promise<unknown>;
        put(path: string, body?: unknown): Promise<unknown>;
        delete(path: string): Promise<unknown>;
    }
}
