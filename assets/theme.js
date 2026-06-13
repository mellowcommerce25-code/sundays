/* ============================================================
   Lövly Shopify Theme — theme.js
   Cart AJAX · Mobile menu · Variant switching · Gallery
   ============================================================ */
'use strict';

/* ── Helpers ── */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const money = cents => {
  if (window.Shopify && window.Shopify.currency) {
    const fmt = window.Shopify.currency.active || 'GBP';
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: fmt }).format(cents / 100);
    } catch (e) { /* fallback below */ }
  }
  return '\u00a3' + (cents / 100).toFixed(2);
};

/* ── Scroll-shadow on header ── */
const header = $('#SiteHeader');
if (header) {
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 10);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ── Mobile menu ── */
const navToggle = $('#NavToggle');
const mobileMenu = $('#MobileMenu');
if (navToggle && mobileMenu) {
  navToggle.addEventListener('click', () => {
    const open = navToggle.getAttribute('aria-expanded') === 'true';
    navToggle.setAttribute('aria-expanded', String(!open));
    navToggle.classList.toggle('is-open', !open);
    mobileMenu.classList.toggle('is-open', !open);
    mobileMenu.setAttribute('aria-hidden', String(open));
  });
  $$('.mobile-nav-link', mobileMenu).forEach(link => {
    link.addEventListener('click', () => {
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.classList.remove('is-open');
      mobileMenu.classList.remove('is-open');
      mobileMenu.setAttribute('aria-hidden', 'true');
    });
  });
}

/* ── Cart Drawer ── */
const cartDrawer = $('#CartDrawer');
const cartOverlay = $('#CartOverlay');
const cartToggle = $('#CartToggle');
const cartClose = $('#CartClose');
const cartBadge = $('#CartBadge');

function openCart() {
  if (!cartDrawer) return;
  cartDrawer.classList.add('is-open');
  cartDrawer.setAttribute('aria-hidden', 'false');
  if (cartOverlay) cartOverlay.classList.add('is-open');
  if (cartToggle) cartToggle.setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
}
function closeCart() {
  if (!cartDrawer) return;
  cartDrawer.classList.remove('is-open');
  cartDrawer.setAttribute('aria-hidden', 'true');
  if (cartOverlay) cartOverlay.classList.remove('is-open');
  if (cartToggle) cartToggle.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}
if (cartToggle) cartToggle.addEventListener('click', openCart);
if (cartClose) cartClose.addEventListener('click', closeCart);
if (cartOverlay) cartOverlay.addEventListener('click', closeCart);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCart(); });

/* Fetch and re-render cart drawer */
async function refreshCartDrawer() {
  try {
    const res = await fetch('/?section_id=cart-drawer');
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const newBody = doc.querySelector('#CartDrawerBody');
    const newFooter = doc.querySelector('#CartDrawerFooter');
    const newBadge = doc.querySelector('#CartBadge');
    if (newBody) {
      const body = $('#CartDrawerBody');
      if (body) body.innerHTML = newBody.innerHTML;
    }
    if (newFooter) {
      const footer = $('#CartDrawerFooter');
      if (footer) { footer.innerHTML = newFooter.innerHTML; footer.hidden = newFooter.hidden; }
    }
    if (newBadge && cartBadge) {
      cartBadge.textContent = newBadge.textContent;
      cartBadge.hidden = newBadge.hidden;
    }
    bindCartEvents();
  } catch (e) { console.error('Cart refresh failed', e); }
}

/* Cart AJAX: add item */
async function addToCart(variantId, quantity = 1) {
  const url = (window.routes && window.routes.cart_add_url) || '/cart/add.js';
  const body = JSON.stringify({ id: variantId, quantity: quantity });
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: body
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.description || 'Add to cart failed');
  }
  return res.json();
}

/* Cart AJAX: update quantity */
async function updateCartItem(key, quantity) {
  const url = (window.routes && window.routes.cart_change_url) || '/cart/change.js';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ id: key, quantity: quantity })
  });
  if (!res.ok) throw new Error('Cart update failed');
  return res.json();
}

/* Bind qty + remove events inside cart drawer */
function bindCartEvents() {
  $$('.qty-btn[data-key]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.key;
      const action = btn.dataset.action;
      const item = btn.closest('.cart-item');
      const qtyEl = item ? item.querySelector('.qty-val') : null;
      if (!qtyEl) return;
      let qty = parseInt(qtyEl.textContent, 10);
      qty = action === 'increase' ? qty + 1 : Math.max(0, qty - 1);
      await updateCartItem(key, qty);
      await refreshCartDrawer();
    });
  });
  $$('.cart-item__remove[data-key]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await updateCartItem(btn.dataset.key, 0);
      await refreshCartDrawer();
    });
  });
}
bindCartEvents();

/* ── Product Page ── */
const productPage = $('#ProductPage');
if (productPage) {
  const productJSON = $('#ProductJSON');
  const product = productJSON ? JSON.parse(productJSON.textContent) : null;
  const variantIdInput = $('#ProductFormVariantId');
  const addToCartBtn = $('#AddToCartBtn');
  const addToCartText = $('#AddToCartText');
  const addToCartSpinner = $('#AddToCartSpinner');
  const priceEl = $('#ProductPrice');
  const qtyInput = $('#QuantityInput');
  const qtyFormInput = $('#ProductFormQuantity');
  const galleryMain = $('#GalleryMain');
  const galleryThumbs = $('#GalleryThumbs');

  /* Variant state */
  let selectedOptions = {};
  if (product) {
    product.options.forEach((opt, i) => {
      const sel = product.variants.find(v => v.available) || product.variants[0];
      selectedOptions[i] = sel ? sel['option' + (i + 1)] : null;
    });
  }

  function findVariant() {
    if (!product) return null;
    return product.variants.find(v =>
      product.options.every((opt, i) => v['option' + (i + 1)] === selectedOptions[i])
    ) || null;
  }

  function updateVariantUI(variant) {
    if (!variant) return;
    /* Update hidden form input */
    if (variantIdInput) variantIdInput.value = variant.id;
    /* Update price display */
    if (priceEl) {
      const compare = variant.compare_at_price;
      const price = variant.price;
      if (compare && compare > price) {
        priceEl.innerHTML =
          '<span class="price-current price-current--sale">' + money(price) + '</span>' +
          '<s class="price-compare">' + money(compare) + '</s>' +
          '<span class="price-badge">Save ' + money(compare - price) + '</span>';
      } else {
        priceEl.innerHTML = '<span class="price-current">' + money(price) + '</span>';
      }
    }
    /* Update ATC button state */
    if (addToCartBtn) {
      addToCartBtn.disabled = !variant.available;
      if (addToCartText) {
        addToCartText.textContent = variant.available ? 'Add to Bag' : 'Sold Out';
      }
    }
    /* Update URL with variant id (for sharing) */
    if (window.history && window.history.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.set('variant', variant.id);
      window.history.replaceState({}, '', url.toString());
    }
    /* Gallery: switch to variant featured image */
    if (variant.featured_image && galleryMain && product) {
      const idx = product.images.findIndex(img => img.id === variant.featured_image.id);
      if (idx >= 0) switchGallery(idx);
    }
  }

  /* Variant button clicks */
  $$('.variant-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const optIdx = parseInt(btn.dataset.optionIndex, 10);
      const value = btn.dataset.value;
      selectedOptions[optIdx] = value;
      /* Update active state */
      $$('.variant-btn').forEach(b => {
        if (parseInt(b.dataset.optionIndex, 10) === optIdx) {
          b.classList.toggle('is-selected', b.dataset.value === value);
        }
      });
      /* Update label */
      const label = $('.variant-selected-value[data-option-index="' + optIdx + '"]');
      if (label) label.textContent = value;
      /* Find and apply variant */
      const variant = findVariant();
      if (variant) updateVariantUI(variant);
    });
  });

  /* Quantity stepper */
  const qtyDecrease = $('#QtyDecrease');
  const qtyIncrease = $('#QtyIncrease');
  function syncQty() {
    if (qtyFormInput && qtyInput) qtyFormInput.value = qtyInput.value;
  }
  if (qtyDecrease) qtyDecrease.addEventListener('click', () => {
    if (qtyInput) { qtyInput.value = Math.max(1, parseInt(qtyInput.value, 10) - 1); syncQty(); }
  });
  if (qtyIncrease) qtyIncrease.addEventListener('click', () => {
    if (qtyInput) { qtyInput.value = parseInt(qtyInput.value, 10) + 1; syncQty(); }
  });
  if (qtyInput) qtyInput.addEventListener('change', syncQty);

  /* Add to Cart — intercept form submit for AJAX + drawer */
  const productForm = $('[data-type="add-to-cart-form"]');
  if (productForm) {
    productForm.addEventListener('submit', async e => {
      e.preventDefault();
      const variantId = variantIdInput ? parseInt(variantIdInput.value, 10) : null;
      const qty = qtyInput ? parseInt(qtyInput.value, 10) : 1;
      if (!variantId) return;
      /* Loading state */
      if (addToCartBtn) addToCartBtn.disabled = true;
      if (addToCartText) addToCartText.hidden = true;
      if (addToCartSpinner) addToCartSpinner.hidden = false;
      try {
        await addToCart(variantId, qty);
        await refreshCartDrawer();
        openCart();
      } catch (err) {
        console.error('Add to cart error:', err);
        alert(err.message || 'Sorry, something went wrong. Please try again.');
      } finally {
        if (addToCartBtn) addToCartBtn.disabled = false;
        if (addToCartText) addToCartText.hidden = false;
        if (addToCartSpinner) addToCartSpinner.hidden = true;
      }
    });
  }

  /* Gallery thumbnails */
  function switchGallery(idx) {
    $$('.gallery-slide', galleryMain).forEach((s, i) => s.classList.toggle('is-active', i === idx));
    if (galleryThumbs) {
      $$('.gallery-thumb', galleryThumbs).forEach((t, i) => t.classList.toggle('is-active', i === idx));
    }
  }
  if (galleryThumbs) {
    $$('.gallery-thumb', galleryThumbs).forEach(thumb => {
      thumb.addEventListener('click', () => switchGallery(parseInt(thumb.dataset.index, 10)));
    });
  }
}

/* ── Cart Page qty/remove ── */
$$('.cart-page-item .qty-btn[data-key]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const key = btn.dataset.key;
    const action = btn.dataset.action;
    const item = btn.closest('.cart-page-item');
    const qtyInput = item ? item.querySelector('.qty-input') : null;
    if (!qtyInput) return;
    let qty = parseInt(qtyInput.value, 10);
    qty = action === 'increase' ? qty + 1 : Math.max(0, qty - 1);
    qtyInput.value = qty;
    await updateCartItem(key, qty);
    window.location.reload();
  });
});
$$('.cart-page-item .cart-item__remove[data-key]').forEach(btn => {
  btn.addEventListener('click', async () => {
    await updateCartItem(btn.dataset.key, 0);
    window.location.reload();
  });
});
