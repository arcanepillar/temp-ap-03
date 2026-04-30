export const TEMPLATE_VERSION_INCREMENT = 0.01;

export function roundTemplateVersion(version: number) {
    return Math.round(version * 100) / 100;
}

export function nextTemplateVersion(version: number | null | undefined) {
    return roundTemplateVersion(Number(version ?? 1) + TEMPLATE_VERSION_INCREMENT);
}

export function formatTemplateVersion(version: number | string | null | undefined) {
    const numeric = Number(version ?? 0);
    return Number.isFinite(numeric) ? numeric.toFixed(2) : '0.00';
}
