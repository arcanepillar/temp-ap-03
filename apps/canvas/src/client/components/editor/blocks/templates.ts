/**
 * @module client/blocks/templates
 * Full-page starter templates for Canvas.
 *
 * Templates are registered as GrapesJS blocks in the 'Templates' category.
 * Dragging inserts a template via GrapesJS. Clicking a template in the custom
 * block panel opens a replace/insert choice so merchants do not accidentally
 * wipe an in-progress page.
 * Each template is pure HTML/CSS — no runtime JS dependencies. Interactive
 * elements within a template (tabs, accordion) still emit data-ap-* attributes
 * that are handled by the shared runtime JS at publish time.
 *
 * Available templates:
 *   - landing-page     — Hero + features + testimonial + CTA footer
 *   - product-landing  — Product hero + specs + reviews + buy section
 *   - about-page       — Brand story + team + values + contact CTA
 *   - faq-page         — Intro + accordion FAQ + contact footer
 *   - promo-page       — Sale banner + countdown + product grid + trust badges
 */
import type { Editor } from 'grapesjs';
import { THUMB_TEMPLATE } from './thumbnails';

/**
 * Converts legacy template literals to design-token-aware HTML.
 * Keeping this as a narrow transform lets the source templates remain readable
 * while ensuring newly inserted templates inherit store settings immediately.
 */
function tokenizedTemplate(html: string): string {
    return html
        .replaceAll('#6366f1', 'var(--ap-color-primary)')
        .replaceAll('#a5b4fc', 'color-mix(in srgb, var(--ap-color-primary) 55%, #fff)')
        .replaceAll('#f59e0b', 'var(--ap-color-accent)')
        .replaceAll('#fbbf24', 'var(--ap-color-accent)')
        .replaceAll('#1e1e2e', 'var(--ap-color-secondary)')
        .replaceAll('#1e293b', 'var(--ap-color-text)')
        .replaceAll('#374151', 'var(--ap-color-text)')
        .replaceAll('#64748b', 'color-mix(in srgb, var(--ap-color-text) 62%, var(--ap-color-background))')
        .replaceAll('#94a3b8', 'color-mix(in srgb, var(--ap-color-text) 45%, var(--ap-color-background))')
        .replaceAll('#f8fafc', 'color-mix(in srgb, var(--ap-color-primary) 5%, var(--ap-color-background))')
        .replaceAll('#f1f5f9', 'color-mix(in srgb, var(--ap-color-primary) 8%, var(--ap-color-background))')
        .replaceAll('max-width:1000px', 'max-width:var(--ap-content-width)')
        .replaceAll('max-width:900px', 'max-width:min(900px, var(--ap-content-width))')
        .replaceAll('max-width:800px', 'max-width:min(800px, var(--ap-content-width))')
        .replaceAll('padding:80px 24px', 'padding:var(--ap-section-padding) 24px')
        .replaceAll('padding:64px 24px', 'padding:calc(var(--ap-section-padding) * 0.8) 24px')
        .replaceAll('border-radius:16px', 'border-radius:calc(var(--ap-radius) * 2)')
        .replaceAll('border-radius:12px', 'border-radius:calc(var(--ap-radius) * 1.5)')
        .replaceAll('border-radius:10px', 'border-radius:calc(var(--ap-radius) * 1.25)')
        .replaceAll('border-radius:8px', 'border-radius:var(--ap-radius)');
}

export function registerTemplateBlocks(editor: Editor) {
    const bm = editor.Blocks;

    bm.add('tpl-landing-page', {
        label: 'Landing Page',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-landing">
  <!-- Hero -->
  <section style="background:#1e1e2e;padding:100px 24px;text-align:center;color:#fff">
    <p style="font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.15em;color:#a5b4fc;margin:0 0 12px">Introducing</p>
    <h1 style="font-size:3rem;font-weight:800;margin:0 0 20px;line-height:1.15">The product your customers<br>have been waiting for</h1>
    <p style="font-size:1.125rem;color:#94a3b8;max-width:560px;margin:0 auto 36px;line-height:1.7">One clear sentence that nails your value proposition. Focus on the outcome, not the feature.</p>
    <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
      <a href="#" style="background:#6366f1;color:#fff;padding:14px 36px;border-radius:8px;text-decoration:none;font-weight:700;font-size:0.9375rem">Get started free</a>
      <a href="#" style="background:transparent;border:1px solid rgba(255,255,255,.2);color:#fff;padding:14px 36px;border-radius:8px;text-decoration:none;font-weight:600;font-size:0.9375rem">See how it works →</a>
    </div>
  </section>

  <!-- Feature grid -->
  <section style="padding:80px 24px;background:#f8fafc;max-width:1000px;margin:0 auto">
    <h2 style="text-align:center;font-size:1.75rem;font-weight:700;margin:0 0 48px">Everything you need</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:32px">
      ${[['⚡', 'Blazing fast', 'Optimised for Core Web Vitals out of the box.'],
         ['🎨', 'Fully branded', 'Match your store colours and fonts exactly.'],
         ['🔒', 'Secure by default', 'Every page is served over HTTPS with CSP headers.'],
         ['📱', 'Mobile-first', 'Responsive layouts that look great on any device.']].map(([icon, title, body]) => `
      <div style="text-align:center;padding:24px 16px">
        <div style="font-size:2rem;margin-bottom:12px">${icon}</div>
        <h3 style="margin:0 0 8px;font-size:1rem;font-weight:700">${title}</h3>
        <p style="margin:0;color:#64748b;font-size:0.875rem;line-height:1.6">${body}</p>
      </div>`).join('')}
    </div>
  </section>

  <!-- Testimonial -->
  <section style="background:#1e1e2e;padding:80px 24px;text-align:center">
    <div style="max-width:640px;margin:0 auto">
      <div style="color:#f59e0b;font-size:1.25rem;margin-bottom:20px">★★★★★</div>
      <blockquote style="margin:0 0 24px;font-size:1.375rem;font-weight:600;color:#fff;line-height:1.5">
        "This is exactly what we needed. Our conversion rate went up 32% in the first month."
      </blockquote>
      <p style="margin:0;color:#94a3b8;font-size:0.875rem">— Alex Carter, Founder of Example Co.</p>
    </div>
  </section>

  <!-- CTA footer -->
  <section style="padding:80px 24px;text-align:center;background:#f8fafc">
    <h2 style="font-size:2rem;font-weight:700;margin:0 0 16px">Ready to get started?</h2>
    <p style="color:#64748b;margin:0 0 32px;font-size:1rem">Join thousands of merchants building better pages.</p>
    <a href="#" style="background:#6366f1;color:#fff;padding:16px 40px;border-radius:8px;text-decoration:none;font-weight:700;font-size:1rem">Start for free today</a>
  </section>
</div>`),
    });

    bm.add('tpl-product-landing', {
        label: 'Product Landing',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-product">
  <!-- Product hero -->
  <section style="display:flex;align-items:center;gap:48px;padding:64px 24px;max-width:1000px;margin:0 auto;flex-wrap:wrap">
    <div style="flex:1;min-width:280px;background:#f1f5f9;border-radius:16px;height:380px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:0.875rem">
      Product image
    </div>
    <div style="flex:1;min-width:280px">
      <p style="margin:0 0 6px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.1em;color:#6366f1;font-weight:600">New arrival</p>
      <h1 style="margin:0 0 16px;font-size:2.25rem;font-weight:800;line-height:1.2">Product Name Here</h1>
      <div style="color:#f59e0b;margin-bottom:8px">★★★★★ <span style="color:#64748b;font-size:0.8125rem">(127 reviews)</span></div>
      <p style="margin:0 0 24px;color:#64748b;line-height:1.7">Describe the product in 2–3 sentences. Focus on the key benefit and what makes it different from alternatives.</p>
      <p style="font-size:2rem;font-weight:800;margin:0 0 24px;color:#1e293b">$149.00</p>
      <a href="#" style="display:block;background:#6366f1;color:#fff;padding:14px 0;border-radius:8px;text-decoration:none;font-weight:700;text-align:center;font-size:1rem;margin-bottom:12px">Add to cart</a>
      <a href="#" style="display:block;border:1px solid #e2e8f0;color:#374151;padding:13px 0;border-radius:8px;text-decoration:none;font-weight:600;text-align:center;font-size:0.9375rem">Buy now</a>
    </div>
  </section>

  <!-- Specs -->
  <section style="background:#f8fafc;padding:64px 24px">
    <div style="max-width:800px;margin:0 auto">
      <h2 style="font-size:1.5rem;font-weight:700;margin:0 0 32px">Specifications</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#fff">
        ${[['Material', 'Premium grade aluminium alloy'],
           ['Dimensions', '24 × 16 × 4 cm'],
           ['Weight', '320g'],
           ['Warranty', '2-year manufacturer warranty'],
           ['Ships from', 'Sydney, Australia'],
           ['SKU', 'PRD-001-BLK']].map(([k, v], i) => `
        <div style="padding:14px 20px;${i % 2 === 0 ? 'border-right:1px solid #e2e8f0;' : ''}border-bottom:1px solid #e2e8f0;${i >= 4 ? 'border-bottom:none;' : ''}">
          <p style="margin:0 0 2px;font-size:0.75rem;color:#94a3b8;font-weight:500">${k}</p>
          <p style="margin:0;font-size:0.875rem;color:#1e293b;font-weight:600">${v}</p>
        </div>`).join('')}
      </div>
    </div>
  </section>

  <!-- Reviews -->
  <section style="padding:64px 24px;max-width:800px;margin:0 auto">
    <h2 style="font-size:1.5rem;font-weight:700;margin:0 0 32px">Customer reviews</h2>
    <div style="space-y:16px;display:flex;flex-direction:column;gap:20px">
      ${[['Sarah M.', 5, 'Exactly as described. Fast shipping and very well packaged.'],
         ['James K.', 5, 'Best purchase I\'ve made this year. Highly recommend.'],
         ['Priya L.', 4, 'Great quality. Took a couple of days longer than expected but worth the wait.']].map(([name, stars, review]) => `
      <div style="border:1px solid #e2e8f0;border-radius:10px;padding:20px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <p style="margin:0;font-weight:600;font-size:0.875rem">${name}</p>
          <span style="color:#f59e0b;font-size:0.875rem">${'★'.repeat(stars as number)}</span>
        </div>
        <p style="margin:0;color:#64748b;font-size:0.875rem;line-height:1.6">"${review}"</p>
      </div>`).join('')}
    </div>
  </section>
</div>`),
    });

    bm.add('tpl-about-page', {
        label: 'About Page',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-about">
  <!-- Brand story hero -->
  <section style="padding:80px 24px;max-width:760px;margin:0 auto;text-align:center">
    <p style="font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.15em;color:#6366f1;font-weight:600;margin:0 0 12px">Our story</p>
    <h1 style="font-size:2.5rem;font-weight:800;margin:0 0 20px;line-height:1.2">Built by people who care about the details</h1>
    <p style="color:#64748b;font-size:1.0625rem;line-height:1.75;margin:0">
      We started this business because we couldn't find a product we actually loved. Two years and a few hundred prototypes later, here we are — making the thing we wish existed.
    </p>
  </section>

  <!-- Brand image -->
  <div style="padding:0 24px;max-width:900px;margin:0 auto 80px">
    <div style="background:#f1f5f9;border-radius:16px;height:400px;display:flex;align-items:center;justify-content:center;color:#94a3b8">
      Team or brand photo
    </div>
  </div>

  <!-- Values -->
  <section style="background:#f8fafc;padding:80px 24px">
    <div style="max-width:900px;margin:0 auto">
      <h2 style="text-align:center;font-size:1.75rem;font-weight:700;margin:0 0 48px">What we stand for</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:32px">
        ${[['🌱', 'Sustainability', 'Every order is carbon-neutral. We plant one tree for every product sold.'],
           ['🤝', 'Community', 'We give 1% of revenue to local maker programs and small business grants.'],
           ['✨', 'Quality first', 'We\'d rather sell fewer things that last longer than more things that don\'t.']].map(([icon, title, body]) => `
        <div style="background:#fff;border-radius:12px;padding:28px;border:1px solid #e2e8f0">
          <div style="font-size:1.75rem;margin-bottom:12px">${icon}</div>
          <h3 style="margin:0 0 10px;font-size:1rem;font-weight:700">${title}</h3>
          <p style="margin:0;color:#64748b;font-size:0.875rem;line-height:1.6">${body}</p>
        </div>`).join('')}
      </div>
    </div>
  </section>

  <!-- Contact CTA -->
  <section style="padding:80px 24px;text-align:center">
    <h2 style="font-size:1.75rem;font-weight:700;margin:0 0 12px">Get in touch</h2>
    <p style="color:#64748b;margin:0 0 28px">We'd love to hear from you.</p>
    <a href="mailto:hello@example.com" style="background:#6366f1;color:#fff;padding:14px 36px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block">Email us</a>
  </section>
</div>`),
    });

    bm.add('tpl-faq-page', {
        label: 'FAQ Page',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-faq">
  <!-- Intro -->
  <section style="padding:72px 24px;text-align:center;background:#1e1e2e;color:#fff">
    <h1 style="font-size:2.5rem;font-weight:800;margin:0 0 16px">Frequently asked questions</h1>
    <p style="color:#94a3b8;font-size:1.0625rem;max-width:520px;margin:0 auto">
      Can't find the answer? <a href="#contact" style="color:#a5b4fc;text-decoration:underline">Contact our support team</a>.
    </p>
  </section>

  <!-- Accordion -->
  <section style="padding:64px 24px;max-width:720px;margin:0 auto" data-ap-accordion>
    ${[['What payment methods do you accept?',
        'We accept Visa, Mastercard, American Express, PayPal, Apple Pay, and Google Pay.'],
       ['How long does shipping take?',
        'Standard shipping takes 3–5 business days. Express (1–2 days) and overnight options are available at checkout.'],
       ['Can I return or exchange my order?',
        'Yes — we offer free returns within 30 days of delivery. Items must be unused and in original packaging.'],
       ['Do you ship internationally?',
        'We ship to 40+ countries. International shipping rates and estimated delivery times are shown at checkout.'],
       ['How do I track my order?',
        'You\'ll receive a tracking link by email as soon as your order ships. Orders typically ship within 1 business day.'],
       ['Do you offer gift wrapping?',
        'Yes! Add gift wrapping at checkout for $4.99. You can include a personalised message at no extra charge.']].map(([q, a]) => `
    <div data-ap-item style="border-bottom:1px solid #e2e8f0">
      <button data-ap-trigger style="width:100%;text-align:left;padding:18px 0;background:none;border:none;cursor:pointer;font-weight:600;font-size:0.9375rem;display:flex;justify-content:space-between;align-items:center;color:#1e293b">
        ${q}
        <span data-ap-icon style="font-size:1.25rem;color:#6366f1;transition:transform 0.2s;flex-shrink:0;margin-left:16px">+</span>
      </button>
      <div data-ap-panel style="display:none;padding:0 0 18px">
        <p style="margin:0;color:#64748b;line-height:1.7">${a}</p>
      </div>
    </div>`).join('')}
  </section>

  <!-- Contact footer -->
  <section id="contact" style="background:#f8fafc;padding:64px 24px;text-align:center">
    <h2 style="font-size:1.5rem;font-weight:700;margin:0 0 8px">Still have questions?</h2>
    <p style="color:#64748b;margin:0 0 24px">Our team is here to help Monday–Friday, 9am–5pm.</p>
    <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
      <a href="mailto:help@example.com" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600">Email support</a>
      <a href="#" style="border:1px solid #e2e8f0;color:#374151;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600">Live chat</a>
    </div>
  </section>
</div>`),
    });

    bm.add('tpl-promo-page', {
        label: 'Promo / Sale Page',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-promo">
  <!-- Announcement bar -->
  <div style="background:#dc2626;color:#fff;text-align:center;padding:10px 24px;font-size:0.875rem;font-weight:600">
    🔥 Biggest sale of the year — ends Sunday midnight
  </div>

  <!-- Sale hero -->
  <section style="background:#1e1e2e;padding:80px 24px;text-align:center;color:#fff">
    <p style="margin:0 0 8px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.15em;color:#fca5a5">Limited time</p>
    <h1 style="margin:0 0 16px;font-size:3rem;font-weight:900;line-height:1.1">
      Up to <span style="color:#fbbf24">50% off</span><br>sitewide
    </h1>
    <p style="color:#94a3b8;margin:0 0 32px;font-size:1.0625rem">No code needed. Discount applied automatically at checkout.</p>
    <a href="#" style="background:#fbbf24;color:#1e1e2e;padding:14px 40px;border-radius:8px;text-decoration:none;font-weight:800;font-size:1rem">Shop the sale</a>
  </section>

  <!-- Countdown -->
  <div class="ap-countdown" data-ap-countdown data-ap-end="${new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()}" style="background:#dc2626;color:#fff;text-align:center;padding:24px">
    <p style="margin:0 0 8px;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.1em;opacity:0.8">Sale ends in</p>
    <div style="display:flex;justify-content:center;gap:16px">
      <div><span data-ap-days style="display:block;font-size:2rem;font-weight:800">00</span><span style="font-size:0.7rem;opacity:0.7">DAYS</span></div>
      <span style="font-size:2rem;font-weight:800">:</span>
      <div><span data-ap-hours style="display:block;font-size:2rem;font-weight:800">00</span><span style="font-size:0.7rem;opacity:0.7">HRS</span></div>
      <span style="font-size:2rem;font-weight:800">:</span>
      <div><span data-ap-minutes style="display:block;font-size:2rem;font-weight:800">00</span><span style="font-size:0.7rem;opacity:0.7">MIN</span></div>
      <span style="font-size:2rem;font-weight:800">:</span>
      <div><span data-ap-seconds style="display:block;font-size:2rem;font-weight:800">00</span><span style="font-size:0.7rem;opacity:0.7">SEC</span></div>
    </div>
  </div>

  <!-- Product grid (static placeholder) -->
  <section style="padding:48px 24px;max-width:1100px;margin:0 auto">
    <h2 style="font-size:1.5rem;font-weight:700;margin:0 0 32px;text-align:center">Sale picks</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px">
      ${[1, 2, 3, 4].map((i) => `
      <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;position:relative">
        <span style="position:absolute;top:10px;left:10px;background:#dc2626;color:#fff;padding:3px 8px;border-radius:999px;font-size:0.7rem;font-weight:700">SALE</span>
        <img src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Product+${i}" alt="Product ${i}" style="width:100%;height:200px;object-fit:cover;display:block"/>
        <div style="padding:12px">
          <p style="margin:0 0 4px;font-size:0.8125rem;font-weight:600;color:#1e293b">Product Name ${i}</p>
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:0.875rem;font-weight:700;color:#dc2626">$49.00</span>
            <span style="font-size:0.8125rem;color:#94a3b8;text-decoration:line-through">$89.00</span>
          </div>
        </div>
      </div>`).join('')}
    </div>
  </section>

  <!-- Trust badges -->
  <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:24px;padding:32px 24px;background:#f8fafc;border-top:1px solid #e2e8f0">
    ${[['🔒', 'Secure checkout'], ['🚚', 'Free shipping over $50'], ['↩️', '30-day returns'], ['💬', '24/7 support']].map(([icon, label]) => `
    <div style="display:flex;align-items:center;gap:8px;font-size:0.8125rem;font-weight:600;color:#374151">
      <span>${icon}</span>${label}
    </div>`).join('')}
  </div>
</div>`),
    });

    // ── New BC-specific templates ──────────────────────────────────────────────

    bm.add('tpl-category-landing', {
        label: 'Category Landing',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-category">
  <!-- Category hero -->
  <section style="background:#1e1e2e;padding:80px 24px;text-align:center;color:#fff">
    <p style="margin:0 0 8px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.15em;color:#a5b4fc">Shop by collection</p>
    <h1 style="margin:0 0 16px;font-size:2.5rem;font-weight:800;line-height:1.2">Women's Clothing</h1>
    <p style="color:#94a3b8;max-width:480px;margin:0 auto;font-size:1rem;line-height:1.7">Discover our latest arrivals — from everyday essentials to statement pieces for every occasion.</p>
  </section>

  <!-- Category tiles -->
  <section style="padding:48px 24px;max-width:1000px;margin:0 auto">
    <h2 style="font-size:1.25rem;font-weight:700;margin:0 0 24px">Shop by style</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px">
      ${['Casual', 'Workwear', 'Evening', 'Activewear'].map((name) => `
      <a href="#" style="display:block;position:relative;border-radius:12px;overflow:hidden;text-decoration:none;aspect-ratio:1;background:#e2e8f0">
        <img src="https://placehold.co/300x300/e2e8f0/94a3b8?text=${name}" alt="${name}" style="width:100%;height:100%;object-fit:cover;display:block"/>
        <div style="position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.6),transparent);display:flex;align-items:flex-end;padding:16px">
          <span style="color:#fff;font-weight:700;font-size:1rem">${name}</span>
        </div>
      </a>`).join('')}
    </div>
  </section>

  <!-- Product grid placeholder -->
  <section style="padding:0 24px 64px;max-width:1100px;margin:0 auto">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px">
      <h2 style="margin:0;font-size:1.25rem;font-weight:700">All products</h2>
      <span style="color:#6366f1;font-size:0.875rem;font-weight:600">Sort by: Newest</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px">
      ${[1, 2, 3, 4, 5, 6].map((i) => `
      <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
        <img src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Product+${i}" alt="Product ${i}" style="width:100%;height:200px;object-fit:cover;display:block"/>
        <div style="padding:12px">
          <p style="margin:0 0 4px;font-size:0.8125rem;font-weight:600;color:#1e293b">Product Name ${i}</p>
          <p style="margin:0;font-size:0.875rem;font-weight:700;color:#6366f1">$59.00</p>
        </div>
      </div>`).join('')}
    </div>
  </section>
</div>`),
    });

    bm.add('tpl-gift-guide', {
        label: 'Gift Guide',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-gift">
  <!-- Header -->
  <section style="padding:80px 24px;text-align:center;background:#1e1e2e;color:#fff">
    <p style="margin:0 0 10px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.15em;color:#fbbf24">🎁 Holiday 2025</p>
    <h1 style="margin:0 0 16px;font-size:2.75rem;font-weight:900;line-height:1.15">The ultimate gift guide</h1>
    <p style="color:#94a3b8;max-width:460px;margin:0 auto;font-size:1rem;line-height:1.7">Something for everyone on your list — from stocking stuffers to statement gifts.</p>
  </section>

  <!-- Gift categories -->
  ${[
    ['Gifts under $25', 'Perfect stocking stuffers', '#f8fafc', 25],
    ['Gifts under $50', 'Great for friends & colleagues', '#fff', 50],
    ['Gifts over $100', 'For the special people in your life', '#f8fafc', 100],
  ].map(([title, subtitle, bg, price]) => `
  <section style="padding:64px 24px;background:${bg}">
    <div style="max-width:1000px;margin:0 auto">
      <div style="margin-bottom:32px">
        <h2 style="margin:0 0 4px;font-size:1.5rem;font-weight:700">${title}</h2>
        <p style="margin:0;color:#64748b;font-size:0.9375rem">${subtitle}</p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:20px">
        ${[1, 2, 3].map((i) => `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
          <img src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Gift+${i}" alt="Gift ${i}" style="width:100%;height:180px;object-fit:cover;display:block"/>
          <div style="padding:12px">
            <p style="margin:0 0 4px;font-size:0.8125rem;font-weight:600;color:#1e293b">Gift Idea ${i}</p>
            <p style="margin:0 0 8px;font-size:0.875rem;font-weight:700;color:#6366f1">$${(price as number) / 2 * i}.00</p>
            <a href="#" style="display:block;background:#6366f1;color:#fff;text-align:center;padding:8px;border-radius:6px;text-decoration:none;font-size:0.8125rem;font-weight:600">Add to cart</a>
          </div>
        </div>`).join('')}
      </div>
    </div>
  </section>`).join('')}

  <!-- Trust + shipping note -->
  <section style="padding:32px 24px;background:#1e1e2e;text-align:center;color:#fff">
    <p style="margin:0 0 8px;font-weight:700;font-size:1rem">🚚 Free shipping on orders over $50 · 🎁 Gift wrapping available at checkout</p>
    <p style="margin:0;color:#94a3b8;font-size:0.875rem">Order by December 20 for guaranteed Christmas delivery.</p>
  </section>
</div>`),
    });

    bm.add('tpl-brand-story', {
        label: 'Brand Story',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-brand">
  <!-- Cinematic hero -->
  <section style="position:relative;min-height:540px;display:flex;align-items:center;justify-content:center;background:#1e1e2e;overflow:hidden">
    <img src="https://placehold.co/1400x600/1e1e2e/6366f1?text=Brand+story+hero" alt="Brand hero" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.35"/>
    <div style="position:relative;text-align:center;color:#fff;padding:64px 24px;max-width:700px">
      <p style="margin:0 0 12px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.2em;color:#a5b4fc">Est. 2015</p>
      <h1 style="margin:0 0 20px;font-size:3rem;font-weight:900;line-height:1.1">Crafted with purpose.<br>Worn with pride.</h1>
      <p style="color:#94a3b8;font-size:1.0625rem;line-height:1.7;margin:0">
        We make things that last — not just in quality, but in meaning. Every product has a story. Every purchase supports the makers behind it.
      </p>
    </div>
  </section>

  <!-- Origin story -->
  <section style="display:flex;gap:64px;align-items:center;padding:80px 24px;max-width:1000px;margin:0 auto;flex-wrap:wrap">
    <div style="flex:1;min-width:280px;background:#f1f5f9;border-radius:16px;height:320px;display:flex;align-items:center;justify-content:center;color:#94a3b8">
      Founder photo
    </div>
    <div style="flex:1;min-width:280px">
      <p style="margin:0 0 12px;font-size:0.8125rem;text-transform:uppercase;letter-spacing:0.12em;color:#6366f1;font-weight:600">How it started</p>
      <h2 style="margin:0 0 16px;font-size:1.75rem;font-weight:800;line-height:1.25">From a kitchen table to 50,000 happy customers</h2>
      <p style="color:#64748b;line-height:1.8;margin:0 0 16px">In 2015, our founder Alex started making products for friends who couldn't find what they needed at the shops. What began as a weekend project quickly turned into something much bigger.</p>
      <p style="color:#64748b;line-height:1.8;margin:0">Today we're a team of 12, still guided by the same principle: make something genuinely useful, made to last.</p>
    </div>
  </section>

  <!-- Numbers -->
  <section style="background:#f8fafc;padding:64px 24px">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:40px;max-width:900px;margin:0 auto;text-align:center">
      ${[['50K+', 'Happy customers'], ['98%', 'Satisfaction rate'], ['12', 'Team members'], ['2015', 'Founded']].map(([n, l]) => `
      <div>
        <p style="margin:0 0 6px;font-size:2.5rem;font-weight:900;color:#6366f1">${n}</p>
        <p style="margin:0;color:#64748b;font-size:0.875rem">${l}</p>
      </div>`).join('')}
    </div>
  </section>

  <!-- Mission CTA -->
  <section style="padding:80px 24px;text-align:center;background:#1e1e2e;color:#fff">
    <h2 style="font-size:2rem;font-weight:700;margin:0 0 16px">Join the community</h2>
    <p style="color:#94a3b8;margin:0 0 32px;max-width:440px;margin-left:auto;margin-right:auto;line-height:1.7">Sign up for updates, early access to new products, and stories from the people who make them.</p>
    <a href="#" style="background:#6366f1;color:#fff;padding:14px 40px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block">Join the list</a>
  </section>
</div>`),
    });

    bm.add('tpl-store-policy', {
        label: 'Store Policy Hub',
        category: 'Templates',
        media: THUMB_TEMPLATE,
        content: tokenizedTemplate(`
<div class="ap-tpl-policy">
  <!-- Header -->
  <section style="padding:64px 24px;text-align:center;background:#f8fafc;border-bottom:1px solid #e2e8f0">
    <h1 style="margin:0 0 12px;font-size:2rem;font-weight:800;color:#1e293b">Store Policies</h1>
    <p style="margin:0;color:#64748b;font-size:0.9375rem">Everything you need to know about shopping with us.</p>
  </section>

  <!-- Policy nav -->
  <nav style="display:flex;gap:0;overflow-x:auto;border-bottom:1px solid #e2e8f0;background:#fff">
    ${['Shipping', 'Returns', 'Privacy', 'Terms'].map((label) => `
    <a href="#${label.toLowerCase()}" style="padding:14px 24px;font-size:0.875rem;font-weight:600;color:#6366f1;text-decoration:none;border-bottom:2px solid #6366f1;white-space:nowrap">${label}</a>`).join('')}
  </nav>

  <!-- Policy sections -->
  ${[
    ['Shipping', 'shipping', 'We ship all orders via Australia Post with tracking. Standard delivery takes 3–7 business days. Express options (1–3 days) are available at checkout. Free standard shipping on orders over $75. International shipping is available to 40+ countries — rates calculated at checkout.'],
    ['Returns & Exchanges', 'returns', 'We offer hassle-free returns within 30 days of delivery. Items must be unused, in their original packaging, and accompanied by a receipt. To start a return, email us at returns@example.com with your order number. We\'ll send you a prepaid return label at no cost. Refunds are processed within 5–7 business days of receiving the return.'],
    ['Privacy Policy', 'privacy', 'We collect only the information necessary to process your order and improve your experience. We do not sell or share your personal data with third parties. Your payment details are encrypted and processed securely by our payment provider. You can request a copy of your data or ask us to delete it by contacting privacy@example.com.'],
    ['Terms of Service', 'terms', 'By placing an order, you agree to our terms. Prices are in Australian dollars and include GST. We reserve the right to cancel orders at our discretion. Product availability is subject to change without notice. For any disputes, Australian Consumer Law applies.'],
  ].map(([title, id, content]) => `
  <section id="${id}" style="padding:64px 24px;max-width:800px;margin:0 auto;border-bottom:1px solid #e2e8f0">
    <h2 style="font-size:1.375rem;font-weight:700;margin:0 0 16px;color:#1e293b">${title}</h2>
    <p style="color:#64748b;line-height:1.8;margin:0">${content}</p>
  </section>`).join('')}

  <!-- Contact -->
  <section style="padding:64px 24px;text-align:center;background:#f8fafc">
    <h2 style="font-size:1.25rem;font-weight:700;margin:0 0 8px">Still have questions?</h2>
    <p style="color:#64748b;margin:0 0 20px">Our support team is available Monday–Friday, 9am–5pm AEST.</p>
    <a href="mailto:hello@example.com" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Contact us</a>
  </section>
</div>`),
    });
}
