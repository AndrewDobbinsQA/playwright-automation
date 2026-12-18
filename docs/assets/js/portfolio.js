// Recorded execution result animations

const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
);

const animationDuration = 1000;

function animateResult(counter, bar) {
    const passed = Number(counter.dataset.passed);
    const total = Number(counter.dataset.total);

    let startTime;

    function update(timestamp) {
        startTime ??= timestamp;

        const elapsed = timestamp - startTime;

        const progress = reducedMotion.matches
            ? 1
            : Math.min(elapsed / animationDuration, 1);

        // Ease out towards the final recorded result.
        const easedProgress = 1 - Math.pow(1 - progress, 3);

        const currentPassed = Math.floor(
            passed * easedProgress
        );

        counter.textContent = `${currentPassed}/${total}`;
        bar.style.transform = `scaleX(${easedProgress})`;

        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }

    requestAnimationFrame(update);
}

function initialiseResultAnimations() {
    // Preserve the final results when reduced motion is preferred
    // or viewport observation is unavailable.
    if (
        reducedMotion.matches ||
        !("IntersectionObserver" in window)
    ) {
        return;
    }

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;

                const counter = entry.target.querySelector(
                    "[data-passed][data-total]"
                );

                const bar = entry.target.querySelector(
                    ".result-bar span"
                );

                if (counter && bar) {
                    animateResult(counter, bar);
                }

                // Animate each card only once.
                observer.unobserve(entry.target);
            });
        },
        {
            threshold: 0.2
        }
    );

    document
        .querySelectorAll(".result-card")
        .forEach((card) => {
            const counter = card.querySelector(
                "[data-passed][data-total]"
            );

            const bar = card.querySelector(
                ".result-bar span"
            );

            if (!counter || !bar) return;

            counter.textContent = `0/${counter.dataset.total}`;
            bar.style.transform = "scaleX(0)";

            observer.observe(card);
        });
}

initialiseResultAnimations();
