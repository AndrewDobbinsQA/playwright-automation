// Keep the media URL out of the native player until explicit activation.
(() => {
  const video = document.getElementById('portfolio-demonstration-video');
  const play = document.getElementById('portfolio-demonstration-play');

  if (!video || !play || typeof video.play !== 'function') return;

  play.addEventListener('click', event => {
    // Modified clicks retain the native link behaviour and no-JS fallback.
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    if (play.hidden) return;

    video.controls = true;
    video.removeAttribute('tabindex');
    video.src = play.href;
    play.hidden = true;
    video.focus();

    // Invoke playback within the activation gesture. If playback is blocked,
    // the native controls remain available for an explicit retry.
    video.play().catch(() => {});
  });
})();
