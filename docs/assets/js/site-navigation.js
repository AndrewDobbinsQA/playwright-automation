// Progressive enhancement of the shared portfolio navigation.
(() => {
  const header = document.querySelector('.site-header');
  const toggle = header?.querySelector('.site-nav-toggle');
  const navigation = header?.querySelector('.site-nav');
  if (!toggle || !navigation || typeof window.matchMedia !== 'function') return;

  const compact = window.matchMedia('(max-width: 1024px)');
  // Without responsive observation, leave the normal links accessible.
  if (typeof compact.addEventListener !== 'function') return;

  function setOpen(open) {
    if (!open && navigation.contains(document.activeElement)) toggle.focus();
    navigation.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  function updateLayout() {
    if (compact.matches) {
      toggle.hidden = false;
      // A focused desktop link must not disappear when the viewport narrows.
      setOpen(navigation.contains(document.activeElement));
    } else {
      navigation.hidden = false;
      toggle.setAttribute('aria-expanded', 'false');
      // Keep keyboard focus useful when the toggle is no longer displayed.
      if (document.activeElement === toggle) {
        (navigation.querySelector('[aria-current]') ?? navigation.querySelector('a'))?.focus();
      }
      toggle.hidden = true;
    }
  }

  toggle.addEventListener('click', () => {
    if (compact.matches) setOpen(navigation.hidden);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && compact.matches && !navigation.hidden) {
      event.preventDefault();
      setOpen(false);
    }
  });

  document.addEventListener('click', event => {
    if (compact.matches && !navigation.hidden && !header.contains(event.target)) {
      setOpen(false);
    }
  });

  navigation.addEventListener('click', event => {
    // Preserve native links, including modifier-clicks and opening new tabs.
    if (compact.matches && event.target.closest('a') && !event.ctrlKey &&
        !event.metaKey && !event.shiftKey && !event.altKey) {
      setOpen(false);
    }
  });

  compact.addEventListener('change', updateLayout);
  updateLayout();
})();
