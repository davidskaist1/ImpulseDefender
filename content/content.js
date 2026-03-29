// --- Impulse Defender Content Script ---
// Runs on shopping sites to show nudge banner and cart overlays

(async function() {
  // Check if auto-detect is enabled
  const syncData = await chrome.storage.sync.get('settings');
  const settings = syncData.settings || {};

  if (settings.autoDetect === false) return;

  // --- Nudge Banner ---
  injectNudgeBanner();

  // --- Cart Intercept ---
  if (settings.cartIntercept !== false) {
    const wage = getEffectiveWage(settings);
    if (wage > 0) {
      observeCartButtons(wage);
    }
  }

  function getEffectiveWage(s) {
    const w = parseFloat(s.hourlyWage);
    if (!w) return 0;
    return s.postTax ? w : w * 0.75;
  }

  // --- Banner ---
  function injectNudgeBanner() {
    // Don't re-inject if already present
    if (document.getElementById('impulse-defender-banner')) return;

    const banner = document.createElement('div');
    banner.id = 'impulse-defender-banner';
    banner.innerHTML = `
      <div class="impulse-defender-banner-content">
        <span class="impulse-defender-banner-icon">🛡️</span>
        <span class="impulse-defender-banner-text">
          <strong>Impulse Defender</strong> is watching. Think before you buy.
        </span>
        <button class="impulse-defender-banner-close" id="impulse-defender-close">&times;</button>
      </div>
    `;
    document.body.prepend(banner);

    // Dismiss
    document.getElementById('impulse-defender-close').addEventListener('click', () => {
      banner.classList.add('impulse-defender-banner-hide');
      setTimeout(() => banner.remove(), 300);
    });

    // Auto-hide after 10 seconds
    setTimeout(() => {
      if (banner.parentNode) {
        banner.classList.add('impulse-defender-banner-hide');
        setTimeout(() => banner.remove(), 300);
      }
    }, 10000);
  }

  // --- Cart Button Overlay ---
  function observeCartButtons(wage) {
    // Common selectors for add-to-cart buttons across shopping sites
    const cartSelectors = [
      '#add-to-cart-button',           // Amazon
      '[name="submit.add-to-cart"]',   // Amazon
      '.add-to-cart',
      '[data-testid="add-to-cart"]',
      'button[aria-label*="add to cart" i]',
      'button[aria-label*="Add to Cart" i]',
      'input[value*="Add to Cart" i]',
      '#buyNow',                       // Amazon
      '.buy-now',
      'button[aria-label*="Buy Now" i]',
      '[data-testid="buy-now"]'
    ];

    function findAndTagButtons() {
      cartSelectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(btn => {
          if (btn.dataset.impulseDefenderTagged) return;
          btn.dataset.impulseDefenderTagged = 'true';
          attachOverlay(btn, wage);
        });
      });
    }

    // Also look for buttons by text content
    function findButtonsByText() {
      const buttons = document.querySelectorAll('button, input[type="submit"], a.btn, a.button');
      buttons.forEach(btn => {
        if (btn.dataset.impulseDefenderTagged) return;
        const text = (btn.textContent || btn.value || '').toLowerCase().trim();
        if (text.includes('add to cart') || text.includes('buy now') || text.includes('add to bag')) {
          btn.dataset.impulseDefenderTagged = 'true';
          attachOverlay(btn, wage);
        }
      });
    }

    function attachOverlay(btn, wage) {
      // Try to find the price on the page
      const price = detectPrice();
      if (!price) return;

      const hours = price / wage;
      const timeStr = formatTime(hours);

      // Create a subtle tooltip near the button
      const wrapper = document.createElement('div');
      wrapper.className = 'impulse-defender-cart-tag';
      wrapper.innerHTML = `⏰ ${timeStr} of your life ($${price.toFixed(2)})`;

      // Position relative to button
      btn.style.position = btn.style.position || 'relative';
      if (btn.parentNode) {
        btn.parentNode.style.position = btn.parentNode.style.position || 'relative';
        btn.parentNode.appendChild(wrapper);
      }
    }

    function formatTime(h) {
      const hours = Math.floor(h);
      const minutes = Math.round((h - hours) * 60);
      if (hours === 0) return `${minutes}min`;
      if (minutes === 0) return `${hours}hr`;
      return `${hours}hr ${minutes}min`;
    }

    function detectPrice() {
      // Try common price selectors
      const priceSelectors = [
        '.a-price .a-offscreen',            // Amazon
        '#priceblock_ourprice',             // Amazon
        '#priceblock_dealprice',            // Amazon
        '[data-testid="price"]',
        '.product-price',
        '.price--current',
        '.price-current',
        '[itemprop="price"]',
        '.sale-price',
        '.current-price',
        '.Price-main',                      // Walmart
        '[data-automation="buybox-price"]',  // eBay
      ];

      for (const selector of priceSelectors) {
        const el = document.querySelector(selector);
        if (el) {
          const text = el.textContent || el.getAttribute('content') || '';
          const match = text.match(/[\d,]+\.?\d*/);
          if (match) {
            return parseFloat(match[0].replace(/,/g, ''));
          }
        }
      }
      return null;
    }

    // Run immediately and observe DOM changes
    findAndTagButtons();
    findButtonsByText();

    const observer = new MutationObserver(() => {
      findAndTagButtons();
      findButtonsByText();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }
})();
