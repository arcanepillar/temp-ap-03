/**
 * @module client/blocks/ecommerce
 * General ecommerce blocks available on all Canvas tiers.
 *
 * All blocks use CSS class rules (via the `css` key on the content object) rather
 * than inline `style` attributes, so two instances of the same block share the
 * same CSS rule and can be styled consistently via the class system.
 *
 * Interactive blocks (countdown timer, announcement bar, accordion/FAQ) emit
 * `data-ap-*` attributes consumed by the shared Canvas runtime JS file hosted
 * on R2/Cloudflare CDN. No inline scripts are embedded.
 */
import type { Editor } from 'grapesjs';
import {
    THUMB_ANNOUNCEMENT, THUMB_COUNTDOWN, THUMB_TRUST, THUMB_PROMO,
    THUMB_TESTIMONIALS, THUMB_FAQ,
} from './thumbnails';

export function registerEcommerceBlocks(editor: Editor) {
    const bm = editor.Blocks;
    const cm = editor.Components;

    // ── Component type registrations ──────────────────────────────────────────
    // Blocks whose HTML contains <button> elements need an explicit component type
    // so GrapesJS doesn't treat the button's default droppable:false as a reason
    // to reject the entire block drop. The root element is marked draggable:true
    // (so the block can be repositioned) and droppable:false (it's a self-contained
    // block, not a drop zone for other blocks).

    cm.addType('ap-announcement', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-announcement'),
        model: { defaults: { draggable: true, droppable: false } },
    });

    cm.addType('ap-countdown', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-countdown'),
        model: {
            defaults: {
                draggable: true,
                droppable: false,
                traits: [
                    {
                        type: 'date',
                        name: 'data-ap-end',
                        label: 'End date & time',
                    },
                ],
            },
        },
    });

    cm.addType('ap-faq', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-faq'),
        model: { defaults: { draggable: true, droppable: false } },
    });

    // ── Announcement Bar ──────────────────────────────────────────────────────
    bm.add('announcement-bar', {
        label: 'Announcement Bar',
        category: 'Marketing',
        media: THUMB_ANNOUNCEMENT,
        content: {
            html: `
<div class="ap-announcement" data-ap-announcement>
  <span class="ap-announcement__text">Free shipping on orders over $75! Use code <strong>FREESHIP</strong></span>
  <button class="ap-announcement__close" data-ap-dismiss>&times;</button>
</div>`,
            css: `
.ap-announcement {
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  text-align: center;
  padding: 10px 48px;
  font-size: 0.875rem;
  font-weight: 500;
  position: relative;
}
.ap-announcement__close {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #fff;
  cursor: pointer;
  font-size: 1.25rem;
  line-height: 1;
  opacity: 0.8;
}`,
        },
    });

    // ── Countdown Timer ───────────────────────────────────────────────────────
    bm.add('countdown-timer', {
        label: 'Countdown Timer',
        category: 'Marketing',
        media: THUMB_COUNTDOWN,
        content: {
            html: `
<div class="ap-countdown" data-ap-countdown data-ap-end="">
  <p class="ap-countdown__label">Sale ends in</p>
  <div class="ap-countdown__units">
    <div class="ap-countdown__unit">
      <span class="ap-countdown__value" data-ap-days>00</span>
      <span class="ap-countdown__name">Days</span>
    </div>
    <span class="ap-countdown__sep">:</span>
    <div class="ap-countdown__unit">
      <span class="ap-countdown__value" data-ap-hours>00</span>
      <span class="ap-countdown__name">Hours</span>
    </div>
    <span class="ap-countdown__sep">:</span>
    <div class="ap-countdown__unit">
      <span class="ap-countdown__value" data-ap-minutes>00</span>
      <span class="ap-countdown__name">Mins</span>
    </div>
    <span class="ap-countdown__sep">:</span>
    <div class="ap-countdown__unit">
      <span class="ap-countdown__value" data-ap-seconds>00</span>
      <span class="ap-countdown__name">Secs</span>
    </div>
  </div>
</div>`,
            css: `
.ap-countdown {
  text-align: center;
  padding: 40px 24px;
  background: var(--ap-color-secondary, #1e1e2e);
  color: #fff;
}
.ap-countdown__label {
  margin: 0 0 8px;
  font-size: 0.875rem;
  color: #a0aec0;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}
.ap-countdown__units {
  display: flex;
  justify-content: center;
  gap: 16px;
}
.ap-countdown__unit { text-align: center; }
.ap-countdown__value {
  display: block;
  font-size: 2.5rem;
  font-weight: 700;
  line-height: 1;
}
.ap-countdown__name { font-size: 0.75rem; color: #a0aec0; }
.ap-countdown__sep {
  font-size: 2.5rem;
  font-weight: 700;
  color: var(--ap-color-primary, #6366f1);
}`,
        },
    });

    // ── Trust Badges ──────────────────────────────────────────────────────────
    bm.add('trust-badges', {
        label: 'Trust Badges',
        category: 'Marketing',
        media: THUMB_TRUST,
        content: {
            html: `
<div class="ap-trust">
  <div class="ap-trust__item">
    <span class="ap-trust__icon">🔒</span>
    <div>
      <p class="ap-trust__title">Secure Checkout</p>
      <p class="ap-trust__body">256-bit SSL encryption</p>
    </div>
  </div>
  <div class="ap-trust__item">
    <span class="ap-trust__icon">↩️</span>
    <div>
      <p class="ap-trust__title">Free Returns</p>
      <p class="ap-trust__body">30-day no-fuss returns</p>
    </div>
  </div>
  <div class="ap-trust__item">
    <span class="ap-trust__icon">🚚</span>
    <div>
      <p class="ap-trust__title">Fast Shipping</p>
      <p class="ap-trust__body">Order by 2pm for same-day</p>
    </div>
  </div>
  <div class="ap-trust__item">
    <span class="ap-trust__icon">💬</span>
    <div>
      <p class="ap-trust__title">24/7 Support</p>
      <p class="ap-trust__body">We're always here to help</p>
    </div>
  </div>
</div>`,
            css: `
.ap-trust {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 32px;
  padding: 32px 24px;
  border-top: 1px solid #e2e8f0;
  border-bottom: 1px solid #e2e8f0;
}
.ap-trust__item {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #374151;
}
.ap-trust__icon { font-size: 1.5rem; }
.ap-trust__title { margin: 0; font-weight: 600; font-size: 0.875rem; }
.ap-trust__body { margin: 0; font-size: 0.75rem; color: #6b7280; }`,
        },
    });

    // ── Promo Banner ──────────────────────────────────────────────────────────
    bm.add('promo-banner', {
        label: 'Promo Banner',
        category: 'Marketing',
        media: THUMB_PROMO,
        content: {
            html: `
<section class="ap-promo">
  <img src="https://placehold.co/1200x400/1e1e2e/6366f1" alt="Promo background" class="ap-promo__bg"/>
  <div class="ap-promo__content">
    <p class="ap-promo__eyebrow">Limited time offer</p>
    <h2 class="ap-promo__heading">Up to 40% off</h2>
    <p class="ap-promo__body">Shop our biggest sale of the year. Ends Sunday.</p>
    <a href="#" class="ap-promo__cta">Shop the sale</a>
  </div>
</section>`,
            css: `
.ap-promo {
  position: relative;
  overflow: hidden;
  min-height: 320px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ap-color-secondary, #1e1e2e);
}
.ap-promo__bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.4;
}
.ap-promo__content {
  position: relative;
  text-align: center;
  color: #fff;
  padding: 48px 24px;
  max-width: 600px;
}
.ap-promo__eyebrow {
  margin: 0 0 8px;
  font-size: 0.875rem;
  text-transform: uppercase;
  letter-spacing: 0.15em;
  color: #a5b4fc;
}
.ap-promo__heading {
  margin: 0 0 16px;
  font-size: 2.25rem;
  font-weight: 700;
  line-height: 1.2;
}
.ap-promo__body { margin: 0 0 28px; color: #cbd5e1; font-size: 1rem; }
.ap-promo__cta {
  display: inline-block;
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  padding: 14px 36px;
  border-radius: var(--ap-radius, 8px);
  text-decoration: none;
  font-weight: 600;
}`,
        },
    });

    // ── Testimonials ──────────────────────────────────────────────────────────
    bm.add('testimonials', {
        label: 'Testimonials',
        category: 'Marketing',
        media: THUMB_TESTIMONIALS,
        content: {
            html: `
<section class="ap-testimonials">
  <h2 class="ap-testimonials__heading">What our customers say</h2>
  <div class="ap-testimonials__grid">
    <div class="ap-testimonial">
      <div class="ap-testimonial__stars">★★★★★</div>
      <p class="ap-testimonial__quote">"Absolutely love it. Delivery was fast and the quality exceeded my expectations."</p>
      <p class="ap-testimonial__author">Sarah M.</p>
      <p class="ap-testimonial__role">Verified buyer</p>
    </div>
    <div class="ap-testimonial">
      <div class="ap-testimonial__stars">★★★★★</div>
      <p class="ap-testimonial__quote">"Customer service was outstanding. They resolved my issue within hours."</p>
      <p class="ap-testimonial__author">James K.</p>
      <p class="ap-testimonial__role">Verified buyer</p>
    </div>
    <div class="ap-testimonial">
      <div class="ap-testimonial__stars">★★★★☆</div>
      <p class="ap-testimonial__quote">"Great value. I've already recommended this to three friends and they love it too."</p>
      <p class="ap-testimonial__author">Priya L.</p>
      <p class="ap-testimonial__role">Verified buyer</p>
    </div>
  </div>
</section>`,
            css: `
.ap-testimonials { padding: 64px 24px; background: #f8fafc; }
.ap-testimonials__heading {
  text-align: center;
  font-size: 1.75rem;
  font-weight: 700;
  margin: 0 0 40px;
}
.ap-testimonials__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 24px;
  max-width: 900px;
  margin: 0 auto;
}
.ap-testimonial {
  background: #fff;
  border-radius: var(--ap-radius, 12px);
  padding: 28px;
  box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.ap-testimonial__stars { color: #f59e0b; font-size: 1rem; margin-bottom: 12px; }
.ap-testimonial__quote { margin: 0 0 16px; color: #374151; line-height: 1.7; font-size: 0.9375rem; }
.ap-testimonial__author { margin: 0; font-weight: 600; font-size: 0.875rem; }
.ap-testimonial__role { margin: 0; color: #6b7280; font-size: 0.8125rem; }`,
        },
    });

    // ── FAQ / Accordion ───────────────────────────────────────────────────────
    bm.add('faq-accordion', {
        label: 'FAQ / Accordion',
        category: 'Marketing',
        media: THUMB_FAQ,
        content: {
            html: `
<div class="ap-faq" data-ap-accordion>
  <h2 class="ap-faq__heading">Frequently Asked Questions</h2>
  <div class="ap-faq__item" data-ap-item>
    <button class="ap-faq__trigger" data-ap-trigger>
      How long does shipping take?
      <span class="ap-faq__icon" data-ap-icon>+</span>
    </button>
    <div class="ap-faq__panel" data-ap-panel>
      <p class="ap-faq__answer">Standard shipping takes 3–5 business days. Express options are available at checkout.</p>
    </div>
  </div>
  <div class="ap-faq__item" data-ap-item>
    <button class="ap-faq__trigger" data-ap-trigger>
      What is your return policy?
      <span class="ap-faq__icon" data-ap-icon>+</span>
    </button>
    <div class="ap-faq__panel" data-ap-panel>
      <p class="ap-faq__answer">We offer hassle-free returns within 30 days of purchase. Items must be unused and in original packaging.</p>
    </div>
  </div>
  <div class="ap-faq__item" data-ap-item>
    <button class="ap-faq__trigger" data-ap-trigger>
      Do you offer international shipping?
      <span class="ap-faq__icon" data-ap-icon>+</span>
    </button>
    <div class="ap-faq__panel" data-ap-panel>
      <p class="ap-faq__answer">Yes! We ship to over 40 countries. International shipping rates are calculated at checkout.</p>
    </div>
  </div>
</div>`,
            css: `
.ap-faq { max-width: 720px; margin: 0 auto; padding: 40px 24px; }
.ap-faq__heading { font-size: 1.5rem; font-weight: 700; margin: 0 0 24px; }
.ap-faq__item { border-bottom: 1px solid #e2e8f0; }
.ap-faq__trigger {
  width: 100%;
  text-align: left;
  padding: 16px 0;
  background: none;
  border: none;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.9375rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.ap-faq__icon { font-size: 1.25rem; transition: transform 0.2s; color: var(--ap-color-primary, #6366f1); }
.ap-faq__panel { display: none; padding: 0 0 16px; }
.ap-faq__answer { margin: 0; color: #64748b; line-height: 1.7; }`,
        },
    });
}
