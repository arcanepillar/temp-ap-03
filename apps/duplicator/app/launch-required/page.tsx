const loginUrl = process.env.LOGIN_URL;

/**
 * Shown when proxy rejects a standalone launch before the embedded BigCommerce context
 * has been established.
 */
export default function LaunchRequiredPage() {
    return (
        <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 text-zinc-50">
            <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/5 p-10 shadow-2xl backdrop-blur">
                <p className="text-sm uppercase tracking-[0.3em] text-zinc-400">
                    Embedded Access Only
                </p>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight">
                    Open this app from your BigCommerce admin.
                </h1>
                <p className="mt-4 text-base leading-7 text-zinc-300">
                    Direct standalone access is blocked. Launch the app from the BigCommerce Apps
                    panel so the request is embedded and a valid app session can be established.
                </p>
                {loginUrl ? (
                    <a
                        className="mt-8 inline-flex rounded-full border border-white/15 px-5 py-3 text-sm font-medium text-white transition hover:bg-white/10"
                        href={loginUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        Go to BigCommerce Login
                    </a>
                ) : null}
            </div>
        </main>
    );
}
