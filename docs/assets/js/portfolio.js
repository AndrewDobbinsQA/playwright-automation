// Shared result animations for recorded and dynamically rendered evidence.

const resultAnimationDuration = 2500;
const resultNumberFormat = new Intl.NumberFormat('en-GB');

function animateResult(counter, bar, track, motionPreference) {
    const passed = Number(counter.dataset.passed);
    const total = Number(counter.dataset.total);
    let startTime;

    function update(timestamp) {
        startTime ??= timestamp;

        const progress = motionPreference.matches
            ? 1
            : Math.min((timestamp - startTime) / resultAnimationDuration, 1);

        // Ease out towards the final recorded result.
        const easedProgress = 1 - Math.pow(1 - progress, 3);
        const currentPassed = Math.floor(passed * easedProgress);

        counter.textContent = `${resultNumberFormat.format(currentPassed)}/${resultNumberFormat.format(total)}`;
        bar.style.transform = `scaleX(${easedProgress})`;

        if (progress < 1) {
            requestAnimationFrame(update);
        } else {
            track.dataset.animationState = 'complete';
        }
    }

    requestAnimationFrame(update);
}

function initialiseResultAnimations(cards = document.querySelectorAll('.result-card')) {
    // Preserve final values when motion is reduced or the browser cannot
    // observe or animate elements. The animation is presentation only.
    if (
        typeof matchMedia !== 'function' ||
        typeof IntersectionObserver !== 'function' ||
        typeof requestAnimationFrame !== 'function'
    ) return;

    const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
    if (motionPreference.matches) return;

    const targets = new Map();
    for (const card of cards) {
        const counter = card.querySelector('[data-passed][data-total]');
        const track = card.querySelector('.result-bar');
        const bar = card.querySelector('.result-bar span');

        if (!counter || !track || !bar || track.dataset.animationState) continue;

        const passed = Number(counter.dataset.passed);
        const total = Number(counter.dataset.total);
        if (!Number.isSafeInteger(passed) || !Number.isSafeInteger(total) ||
            passed < 0 || total < passed) continue;

        targets.set(track, { counter, bar, finalText: counter.textContent });
    }

    if (!targets.size) return;
    let observer;

    try {
        observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                const target = targets.get(entry.target);
                if (!entry.isIntersecting || !target ||
                    entry.target.dataset.animationState !== 'pending') continue;

                entry.target.dataset.animationState = 'playing';
                observer.unobserve(entry.target);
                animateResult(target.counter, target.bar, entry.target, motionPreference);
            }
        }, { threshold: 0.2 });

        // Observe the bar itself, not the whole card: a tall expanded card
        // need not fit substantially in the viewport before animating.
        for (const [track, { counter, bar }] of targets) {
            track.dataset.animationState = 'pending';
            counter.textContent = `0/${resultNumberFormat.format(Number(counter.dataset.total))}`;
            bar.style.transform = 'scaleX(0)';
            observer.observe(track);
        }
    } catch {
        // Viewport observation is optional; never hide recorded results.
        observer?.disconnect();
        for (const [track, { counter, bar, finalText }] of targets) {
            track.dataset.animationState = 'idle';
            counter.textContent = finalText;
            bar.style.transform = 'scaleX(1)';
        }
    }
}

// Initialise existing static (historical) result cards. Dynamic cards call
// the same function after their evidence is loaded.
initialiseResultAnimations();
