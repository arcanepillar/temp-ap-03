export interface User {
    email: string;
    id: number;
    username?: string;
}

export interface SessionProps {
    access_token?: string;
    account_uuid?: string;
    context: string;
    owner?: User;
    scope?: string;
    store_hash?: string;
    sub?: string;
    timestamp?: number;
    url?: string;
    user: User;
}

export interface SessionContextProps {
    accessToken: string | null;
    storeHash: string;
    user: User;
}

export interface QueryParams {
    [key: string]: string | string[];
}

export interface ApiConfig {
    apiUrl?: string;
    loginUrl?: string;
}
