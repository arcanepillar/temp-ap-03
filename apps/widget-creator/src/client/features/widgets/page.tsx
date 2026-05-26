'use client';

import { useRouter } from '@/lib/navigation';
import { useSession } from '@/context/session';
import { MerchantTemplateSection } from '@/src/client/components/widgets/merchant-template-section';

/**
 * Main widgets feature page. Renders the merchant template list and provides navigation
 * helpers for creating templates and adding placements. Keeps routing logic here so
 * `MerchantTemplateSection` stays free of navigation concerns.
 */
export default function WidgetsPage() {
    const { withContext } = useSession();
    const router = useRouter();

    /**
     * The SPA router accepts string paths, so flatten `withContext` output (which returns a
     * `{ pathname, query }` object) into a single string before pushing to the router.
     */
    const navTo = (path: string, extra?: Record<string, string | number>) => {
        const nav = withContext(path, extra);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleAddMerchantPlacement = (merchantTemplateId: number) => {
        navTo('/placements/new', { merchantTemplateId });
    };

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6">
                    <div>
                        <h1 className="text-base font-semibold">Widget Creator</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Create custom BigCommerce widgets, publish them to Page Builder,
                            and manage placements across your activated channels.
                        </p>
                    </div>
                </div>

                <MerchantTemplateSection onAddPlacement={handleAddMerchantPlacement} />
            </div>
        </div>
    );
}
