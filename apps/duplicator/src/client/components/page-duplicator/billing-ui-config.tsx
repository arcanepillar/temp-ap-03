import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { TIER_LABELS } from '@/lib/billing/catalog';

export { TIER_LABELS };

export const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline',
    starter: 'secondary',
    pro: 'default',
    plus: 'default',
};

export const STATUS_ICON: Record<string, React.ReactNode> = {
    active: <CheckCircle2 className="size-4 text-green-500" />,
    cancelled: <XCircle className="size-4 text-muted-foreground" />,
    past_due: <XCircle className="size-4 text-destructive" />,
    suspended: <XCircle className="size-4 text-destructive" />,
    trialing: <Clock className="size-4 text-yellow-500" />,
};

export const formatPrice = (price: number) =>
    price % 1 === 0 ? price.toFixed(0) : price.toFixed(2);

export const fmt = (price: number) =>
    price === 0 ? 'Free' : `$${formatPrice(price)}/mo`;

export const formatDate = (date?: string | null) =>
    date ? new Date(date).toLocaleDateString() : null;
