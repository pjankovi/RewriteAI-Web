'use strict';
const source = document.getElementById('source');
const status = document.getElementById('status');
for (const action of ['rewrite', 'answer']) {
  document.getElementById(action).addEventListener('click', () => {
    if (!source.value.trim()) {
      status.textContent = 'Please enter or paste some text first.';
      source.focus();
      return;
    }
    status.textContent = `${action === 'rewrite' ? 'Rewrite' : 'Answer'} button works. AI is not connected yet.`;
  });
}
const worker = document.getElementById('worker');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => { worker.textContent = 'Offline support ready.'; })
    .catch(() => { worker.textContent = 'Offline setup failed. Check the local server.'; });
} else {
  worker.textContent = 'Service workers unavailable. Use localhost or HTTPS.';
}
