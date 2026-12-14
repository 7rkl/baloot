// Plays the one-person game inside the page, in a worker so the table never
// freezes while a bot thinks. Used when the app is built with --dart-define=LOCAL=true.
//
// In:  ['start', saved match or ''] once, then ['command', JSON].
// Out: [state, saved match] after every change, as the server sends states.
'use strict';

const PACE = 800; // time to see each thing a bot does
let wasm;
let timer;
const waiting = [];

function put(text) {
  const bytes = new TextEncoder().encode(text);
  const at = wasm.room(bytes.length);
  new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
}

function read(length) {
  const bytes = new Uint8Array(wasm.memory.buffer, wasm.text_at(), length);
  return new TextDecoder().decode(bytes);
}

const publish = () => postMessage([read(wasm.state()), read(wasm.save())]);

/// The bot thinks during the pause before its move shows, not after it.
function next() {
  if (!wasm.bot_to_act()) return;
  const due = performance.now() + PACE * wasm.beats();
  timer = setTimeout(() => {
    wasm.bot_acts();
    timer = setTimeout(() => {
      publish();
      next();
    }, Math.max(0, due - performance.now()));
  }, 0);
}

function handle([kind, text]) {
  put(text);
  if (kind === 'start') {
    const seed = crypto.getRandomValues(new Uint32Array(2));
    wasm.start(seed[0], seed[1]);
    publish();
    timer = setTimeout(() => {
      wasm.warm_up();
      next();
    }, 50);
  } else if (wasm.command()) {
    clearTimeout(timer);
    publish();
    next();
  }
}

onmessage = (m) => (wasm ? handle(m.data) : waiting.push(m.data));

(async () => {
  const file = await fetch('baloot.wasm' + location.search);
  if (!file.ok) throw new Error(`baloot.wasm: ${file.status}`);
  const { instance } = await WebAssembly.instantiate(await file.arrayBuffer());
  wasm = instance.exports;
  waiting.splice(0).forEach(handle);
})();
