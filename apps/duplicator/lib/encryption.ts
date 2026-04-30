import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ACCESS_TOKEN_PREFIX = 'enc:v1';
const IV_LENGTH = 12;

/**
 * Access tokens are encrypted before they ever reach Postgres. We fail fast during
 * module init so missing or malformed keys break startup instead of silently storing
 * secrets in an unusable format.
 */
const getEncryptionKey = () => {
    const encodedKey = process.env.TOKEN_ENCRYPTION_KEY;

    if (!encodedKey) {
        throw new Error('Missing required environment variable: TOKEN_ENCRYPTION_KEY');
    }

    const key = Buffer.from(encodedKey, 'base64');

    if (key.length !== 32) {
        throw new Error('TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.');
    }

    return key;
};

const encryptionKey = getEncryptionKey();

/**
 * AES-256-GCM gives confidentiality plus tamper detection. The versioned prefix makes
 * key rotation or format migrations possible without guessing how a stored token was encoded.
 */
export const encryptAccessToken = (accessToken: string) => {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(accessToken, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
        ACCESS_TOKEN_PREFIX,
        iv.toString('base64'),
        authTag.toString('base64'),
        ciphertext.toString('base64'),
    ].join(':');
};

/**
 * Rejects anything that does not match the expected envelope before attempting to
 * decrypt, so DB corruption and legacy formats fail loudly.
 */
export const decryptAccessToken = (encryptedAccessToken: string) => {
    const [prefix, version, iv, authTag, ciphertext, ...rest] = encryptedAccessToken.split(':');

    if (
        prefix !== 'enc' ||
        version !== 'v1' ||
        !iv ||
        !authTag ||
        !ciphertext ||
        rest.length > 0
    ) {
        throw new Error('Stored access token is not in the expected encrypted format.');
    }

    const decipher = createDecipheriv(
        'aes-256-gcm',
        encryptionKey,
        Buffer.from(iv, 'base64')
    );

    decipher.setAuthTag(Buffer.from(authTag, 'base64'));

    return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64')),
        decipher.final(),
    ]).toString('utf8');
};
