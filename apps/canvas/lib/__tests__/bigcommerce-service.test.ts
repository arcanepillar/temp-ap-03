import { describe, expect, it, vi } from 'vitest';
import { updatePageBody } from '../services/bigcommerce';
import { bigcommerceClient } from '../auth';

vi.mock('../auth', () => ({
    bigcommerceClient: vi.fn(),
}));

describe('bigcommerce service', () => {
    it('updates the channel-scoped content page body', async () => {
        const put = vi.fn().mockResolvedValue({ data: {} });
        vi.mocked(bigcommerceClient).mockReturnValue({ put } as never);

        await updatePageBody('token', 'abc123', 42, '<!-- ap-editor:start -->', 7);

        expect(put).toHaveBeenCalledWith(
            '/content/pages/42?channel_id=7',
            {
                type: 'page',
                channel_id: 7,
                body: '<!-- ap-editor:start -->',
            },
        );
    });
});
