// Timers in a dedicated worker aren't throttled like a background tab's, so presence keeps ticking.
setInterval(() => postMessage(0), 10_000);
