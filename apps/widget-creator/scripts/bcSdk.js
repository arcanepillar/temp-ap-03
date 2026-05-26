export function bigCommerceSDK() {
    if (typeof window === "undefined") return;

    const s = 'script';
    const id = 'bigcommerce-sdk-js';
    const d = document;
    let js, bcjs = d.getElementsByTagName(s)[0];

    if (d.getElementById(id)) return;

    js = d.createElement(s);
    js.id = id;
    js.async = true;
    js.src = "https://cdn.bigcommerce.com/jssdk/bc-sdk.js";
    bcjs.parentNode.insertBefore(js, bcjs);

    window.bcAsyncInit = function() {
        Bigcommerce.init({
            onLogout: function() {
                // sendBeacon is more reliable than keepalive fetch during page unload
                // and correctly includes origin/referer headers for the CSRF check on /api/logout.
                if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
                    navigator.sendBeacon('/api/logout');
                } else {
                    fetch('/api/logout', {
                        credentials: 'same-origin',
                        method: 'POST',
                    });
                }
            },
        });
    }
}
