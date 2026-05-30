/**
 * Vitest global setup — runs before each test file.
 *
 * Sets a dummy DATABASE_URL so lib/prisma.ts doesn't throw on import.
 * Tests that exercise real DB behavior should use a real DATABASE_URL
 * or mock the modules they depend on.
 */
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';

// Set other required env vars that auth modules need at load time
process.env.CLIENT_ID ??= 'test-client-id';
process.env.CLIENT_SECRET ??= 'test-client-secret';
process.env.AUTH_CALLBACK ??= 'https://test.example.com/api/auth';
process.env.JWT_KEY ??= 'test-jwt-key-at-least-32-chars-long!!';
process.env.TOKEN_ENCRYPTION_KEY ??= '0123456789abcdef0123456789abcdef';
