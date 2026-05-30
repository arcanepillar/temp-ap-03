/**
 * Canvas Runtime — ap-editor-v1.js
 *
 * Shared behaviour for all interactive Canvas blocks. Deployed once to
 * Cloudflare R2/CDN at:
 *   stores/shared/runtime/ap-editor-v1.js
 *
 * Published Canvas pages reference this file via a single <script defer> tag
 * injected by the server at save time. No inline scripts are emitted by blocks.
 *
 * Handles five widget types, each driven entirely by data-ap-* attributes:
 *
 *   ANNOUNCEMENT BAR  [data-ap-announcement]
 *     Reads a per-bar localStorage key so dismiss is remembered per-page-load.
 *     [data-ap-dismiss] button inside hides the bar and sets the key.
 *
 *   COUNTDOWN TIMER   [data-ap-countdown][data-ap-end="<ISO date>"]
 *     Ticks every second. Stops at zero and optionally adds [data-ap-expired].
 *     Inner slots: [data-ap-days], [data-ap-hours], [data-ap-minutes], [data-ap-seconds]
 *
 *   ACCORDION / FAQ   [data-ap-accordion]
 *     Each item: [data-ap-item] > [data-ap-trigger] + [data-ap-panel] + [data-ap-icon]
 *     Click trigger toggles panel visibility. Icon text cycles + / −.
 *     One-open mode: opening one item closes any other open item in the same accordion.
 *
 *   TABS              [data-ap-tabs]
 *     Tab buttons: [data-ap-tab="<id>"]
 *     Panels:      [data-ap-tab-panel="<id>"]
 *     Active tab gets [data-ap-active] attribute (style with CSS).
 *
 *   GALLERY           [data-ap-gallery]
 *     Click on any img opens a full-screen lightbox. Arrow keys / click backdrop closes.
 *     No dependencies — builds the lightbox DOM once on first use.
 *
 * Versioning: bump the filename (v2, v3…) for breaking attribute contract changes.
 * Backwards-compatible additions can be shipped to the same file — all published
 * pages referencing v1 pick them up automatically via CDN cache invalidation.
 *
 * @license MIT
 */
(function () {
  'use strict';

  // ─── Announcement Bar ───────────────────────────────────────────────────────

  /**
   * Each bar gets a stable localStorage key derived from a short hash of its
   * text content so dismiss state survives page navigation but resets if the
   * merchant publishes new copy.
   */
  function initAnnouncementBars() {
    document.querySelectorAll('[data-ap-announcement]').forEach(function (bar) {
      var key = 'ap-bar-' + hashStr(bar.textContent || '');
      if (localStorage.getItem(key) === '1') {
        bar.style.display = 'none';
        return;
      }
      var dismiss = bar.querySelector('[data-ap-dismiss]');
      if (dismiss) {
        dismiss.addEventListener('click', function () {
          bar.style.display = 'none';
          try {
            localStorage.setItem(key, '1');
          } catch {
            // Private browsing or disabled storage should not break dismiss.
          }
        });
      }
    });
  }

  /** djb2 hash — fast, short, good enough for a localStorage namespace key. */
  function hashStr(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = ((h << 5) + h) + str.charCodeAt(i);
      h = h & h; // Convert to 32-bit integer
    }
    return (h >>> 0).toString(36);
  }

  // ─── Countdown Timer ────────────────────────────────────────────────────────

  function initCountdowns() {
    document.querySelectorAll('[data-ap-countdown]').forEach(function (el) {
      var endAttr = el.getAttribute('data-ap-end');
      if (!endAttr) return;

      var endTime = new Date(endAttr).getTime();
      if (isNaN(endTime)) return;

      var daysEl    = el.querySelector('[data-ap-days]');
      var hoursEl   = el.querySelector('[data-ap-hours]');
      var minutesEl = el.querySelector('[data-ap-minutes]');
      var secondsEl = el.querySelector('[data-ap-seconds]');

      function tick() {
        var remaining = endTime - Date.now();

        if (remaining <= 0) {
          // Zero out all slots and mark expired so merchants can style it.
          setSlot(daysEl, '00');
          setSlot(hoursEl, '00');
          setSlot(minutesEl, '00');
          setSlot(secondsEl, '00');
          el.setAttribute('data-ap-expired', '');
          return; // Stop ticking
        }

        var totalSeconds = Math.floor(remaining / 1000);
        var days    = Math.floor(totalSeconds / 86400);
        var hours   = Math.floor((totalSeconds % 86400) / 3600);
        var minutes = Math.floor((totalSeconds % 3600) / 60);
        var seconds = totalSeconds % 60;

        setSlot(daysEl, pad(days));
        setSlot(hoursEl, pad(hours));
        setSlot(minutesEl, pad(minutes));
        setSlot(secondsEl, pad(seconds));

        setTimeout(tick, 1000);
      }

      tick();
    });
  }

  function setSlot(el, text) {
    if (el) el.textContent = text;
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // ─── Accordion / FAQ ────────────────────────────────────────────────────────

  function initAccordions() {
    document.querySelectorAll('[data-ap-accordion]').forEach(function (accordion) {
      accordion.querySelectorAll('[data-ap-item]').forEach(function (item) {
        var trigger = item.querySelector('[data-ap-trigger]');
        var panel   = item.querySelector('[data-ap-panel]');
        var icon    = item.querySelector('[data-ap-icon]');

        if (!trigger || !panel) return;

        trigger.setAttribute('aria-expanded', 'false');
        panel.setAttribute('aria-hidden', 'true');

        trigger.addEventListener('click', function () {
          var isOpen = panel.style.display !== 'none';

          // One-open mode: collapse all other items in this accordion first.
          accordion.querySelectorAll('[data-ap-item]').forEach(function (sibling) {
            if (sibling === item) return;
            var sibPanel   = sibling.querySelector('[data-ap-panel]');
            var sibTrigger = sibling.querySelector('[data-ap-trigger]');
            var sibIcon    = sibling.querySelector('[data-ap-icon]');
            if (sibPanel && sibPanel.style.display !== 'none') {
              sibPanel.style.display = 'none';
              sibPanel.setAttribute('aria-hidden', 'true');
              if (sibTrigger) sibTrigger.setAttribute('aria-expanded', 'false');
              if (sibIcon) sibIcon.textContent = '+';
            }
          });

          // Toggle this item.
          if (isOpen) {
            panel.style.display = 'none';
            panel.setAttribute('aria-hidden', 'true');
            trigger.setAttribute('aria-expanded', 'false');
            if (icon) icon.textContent = '+';
          } else {
            panel.style.display = '';
            panel.setAttribute('aria-hidden', 'false');
            trigger.setAttribute('aria-expanded', 'true');
            if (icon) icon.textContent = '−';
          }
        });
      });
    });
  }

  // ─── Tabs ───────────────────────────────────────────────────────────────────

  function initTabs() {
    document.querySelectorAll('[data-ap-tabs]').forEach(function (container) {
      var tabs   = container.querySelectorAll('[data-ap-tab]');
      var panels = container.querySelectorAll('[data-ap-tab-panel]');

      // Mark the initially-active tab (first tab button without display:none style).
      var activeId = null;
      tabs.forEach(function (tab) {
        if (!activeId && tab.style.display !== 'none') {
          activeId = tab.getAttribute('data-ap-tab');
        }
      });

      function activate(id) {
        tabs.forEach(function (tab) {
          var isActive = tab.getAttribute('data-ap-tab') === id;
          tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
          if (isActive) {
            tab.setAttribute('data-ap-active', '');
          } else {
            tab.removeAttribute('data-ap-active');
          }
        });
        panels.forEach(function (panel) {
          var isActive = panel.getAttribute('data-ap-tab-panel') === id;
          panel.style.display = isActive ? '' : 'none';
          panel.setAttribute('aria-hidden', isActive ? 'false' : 'true');
        });
      }

      tabs.forEach(function (tab) {
        tab.setAttribute('role', 'tab');
        tab.addEventListener('click', function () {
          activate(tab.getAttribute('data-ap-tab'));
        });
        // Keyboard: arrow keys navigate between tabs.
        tab.addEventListener('keydown', function (e) {
          var tabList = Array.from(tabs);
          var idx = tabList.indexOf(tab);
          if (e.key === 'ArrowRight' && idx < tabList.length - 1) {
            tabList[idx + 1].focus();
            activate(tabList[idx + 1].getAttribute('data-ap-tab'));
          } else if (e.key === 'ArrowLeft' && idx > 0) {
            tabList[idx - 1].focus();
            activate(tabList[idx - 1].getAttribute('data-ap-tab'));
          }
        });
      });

      if (activeId) activate(activeId);
    });
  }

  // ─── Gallery Lightbox ───────────────────────────────────────────────────────

  var lightbox = null;
  var lightboxImg = null;
  var galleryImages = [];
  var currentIndex = 0;

  function buildLightbox() {
    if (lightbox) return;

    lightbox = document.createElement('div');
    lightbox.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:99999',
      'background:rgba(0,0,0,.92)', 'display:flex',
      'align-items:center', 'justify-content:center',
      'cursor:zoom-out',
    ].join(';');
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-label', 'Image viewer');

    lightboxImg = document.createElement('img');
    lightboxImg.style.cssText = 'max-width:90vw;max-height:90vh;object-fit:contain;cursor:default;border-radius:4px';
    lightboxImg.addEventListener('click', function (e) { e.stopPropagation(); });

    var prevBtn = createLightboxBtn('❮', '-48px', function () { showImage(currentIndex - 1); });
    var nextBtn = createLightboxBtn('❯', 'auto', function () { showImage(currentIndex + 1); });
    prevBtn.style.left = '16px';
    nextBtn.style.right = '16px';

    var closeBtn = document.createElement('button');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'position:absolute;top:16px;right:16px;background:none;border:none;color:#fff;font-size:1.5rem;cursor:pointer;opacity:.8;padding:8px;line-height:1';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', closeLightbox);

    lightbox.appendChild(lightboxImg);
    lightbox.appendChild(prevBtn);
    lightbox.appendChild(nextBtn);
    lightbox.appendChild(closeBtn);
    lightbox.addEventListener('click', closeLightbox);
    document.body.appendChild(lightbox);
    lightbox.style.display = 'none';

    document.addEventListener('keydown', function (e) {
      if (!lightbox || lightbox.style.display === 'none') return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowRight') showImage(currentIndex + 1);
      if (e.key === 'ArrowLeft')  showImage(currentIndex - 1);
    });
  }

  function createLightboxBtn(label, right, onClick) {
    var btn = document.createElement('button');
    btn.textContent = label;
    btn.style.cssText = [
      'position:absolute', 'top:50%', 'transform:translateY(-50%)',
      'background:rgba(255,255,255,.15)', 'border:none', 'color:#fff',
      'font-size:1.75rem', 'cursor:pointer', 'padding:12px 16px',
      'border-radius:8px', 'line-height:1',
    ].join(';');
    btn.setAttribute('aria-label', label === '❮' ? 'Previous image' : 'Next image');
    btn.addEventListener('click', function (e) { e.stopPropagation(); onClick(); });
    return btn;
  }

  function showImage(index) {
    if (!galleryImages.length) return;
    // Clamp with wrap-around.
    currentIndex = (index + galleryImages.length) % galleryImages.length;
    lightboxImg.src = galleryImages[currentIndex].src;
    lightboxImg.alt = galleryImages[currentIndex].alt || '';
    lightbox.style.display = 'flex';
    // Trap focus in lightbox.
    lightbox.focus();
  }

  function closeLightbox() {
    if (lightbox) lightbox.style.display = 'none';
  }

  function initGalleries() {
    document.querySelectorAll('[data-ap-gallery]').forEach(function (gallery) {
      var imgs = Array.from(gallery.querySelectorAll('img'));
      if (!imgs.length) return;

      buildLightbox();

      imgs.forEach(function (img, idx) {
        img.style.cursor = 'zoom-in';
        img.setAttribute('tabindex', '0');
        img.setAttribute('role', 'button');
        img.setAttribute('aria-label', 'View image ' + (idx + 1));

        function open() {
          galleryImages = imgs;
          showImage(idx);
        }

        img.addEventListener('click', open);
        img.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        });
      });
    });
  }

  // ─── Boot ───────────────────────────────────────────────────────────────────

  // ─── Scroll-triggered Animations ───────────────────────────────────────────

  /**
   * Adds `is-visible` to elements with `data-ap-animation-trigger="scroll"` when
   * they enter the viewport. Uses IntersectionObserver so no polling is needed.
   * Once an element becomes visible the observer disconnects (one-shot reveal).
   *
   * The CSS in ANIMATION_CSS handles the actual animation — this only adds the
   * class that switches from the hidden-by-default state to the animated state.
   */
  function initScrollAnimations() {
    if (typeof IntersectionObserver === 'undefined') return;

    var els = document.querySelectorAll('[data-ap-animation][data-ap-animation-trigger="scroll"]');
    if (!els.length) return;

    els.forEach(function (el) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.disconnect();
          }
        });
      }, { threshold: 0.15 });
      io.observe(el);
    });
  }

  /**
   * DOMContentLoaded is sufficient — the script tag is `defer` so the DOM is
   * already parsed by the time this runs. The readyState guard handles the edge
   * case where the script is loaded dynamically after page load.
   */
  function boot() {
    initAnnouncementBars();
    initCountdowns();
    initAccordions();
    initTabs();
    initGalleries();
    initScrollAnimations();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
