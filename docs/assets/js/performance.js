// Recorded performance dashboard animations. Scoped to the performance page.

(() => {
  const page = document.querySelector(".performance-page");
  if (!page || !("IntersectionObserver" in window)) return;

  const motionPreference = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  if (motionPreference.matches) return;

  const panels = [...page.querySelectorAll("[data-performance-animate]")];
  const formatter = new Intl.NumberFormat("en-GB");
  const duration = 1000;
  let animationsStopped = false;

  function finaliseCounters(panel) {
    panel.querySelectorAll("[data-count-to]").forEach((counter) => {
      counter.textContent = formatter.format(Number(counter.dataset.countTo));
    });
  }

  function animateCounters(panel) {
    const counters = [...panel.querySelectorAll("[data-count-to]")];
    if (!counters.length) return;

    let startTime;

    function frame(timestamp) {
      startTime ??= timestamp;

      const progress =
        animationsStopped || motionPreference.matches
          ? 1
          : Math.min((timestamp - startTime) / duration, 1);

      const easedProgress = 1 - Math.pow(1 - progress, 3);

      counters.forEach((counter) => {
        const target = Number(counter.dataset.countTo);

        counter.textContent = formatter.format(
          Math.floor(target * easedProgress),
        );
      });

      if (progress < 1) requestAnimationFrame(frame);
      else finaliseCounters(panel);
    }

    requestAnimationFrame(frame);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        const panel = entry.target;
        panel.classList.remove("performance-pending");

        if (motionPreference.matches) {
          finaliseCounters(panel);
        } else {
          panel.classList.add("performance-reveal");
          animateCounters(panel);
        }

        observer.unobserve(panel);
      });
    },
    { threshold: 0.15 },
  );

  panels.forEach((panel) => {
    panel.classList.add("performance-pending");

    panel.querySelectorAll("[data-count-to]").forEach((counter) => {
      counter.textContent = "0";
    });

    observer.observe(panel);
  });

  // A preference change must not leave off-screen charts or counters hidden.
  motionPreference.addEventListener("change", (event) => {
    if (!event.matches) return;

    animationsStopped = true;
    observer.disconnect();

    panels.forEach((panel) => {
      panel.classList.remove("performance-pending", "performance-reveal");
      finaliseCounters(panel);
    });
  });
})();
