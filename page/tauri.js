// The desktop app's side of the screen. Rust (src-tauri/src/dashboard.rs) decides what
// the screen shows and emits it as `view`; this draws it and shows the pairing card.

import { render } from './render.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

// The pairing card's words, in the screen's language once a view has said which. Until
// then (the first second after startup) they are English.
let words = {
    pairing_title: 'Scan to control this screen',
    pairing_or_type: 'Or type the token',
    pairing_hint: 'T to show or hide · R for a new token (unpairs every device)',
    pairing_unavailable: 'The control panel is unavailable',
    pairing_port_hint: 'Close whatever else uses port {port}, then restart Idleview',
};

function show(view) {
    render(view);
    const title = view.labels && view.labels.pairing_title;
    if (title && title !== words.pairing_title) {
        words = { ...words, ...view.labels };
        // A card already up (the startup one, say) switches language with the screen.
        if (cardShowing()) redrawPairingCard();
    }
}

// Listen first, then ask for the current view, so nothing emitted in between is lost.
listen('view', (event) => show(event.payload))
    .then(() => invoke('get_view'))
    .then((view) => view && show(view));

// ===== Pairing =====
//
// The control panel needs a token to change anything, and this screen is the only
// place it is shown: for 30 seconds at startup, so a phone can be paired even on a
// screen with no keyboard, and on demand with T. With the card showing, R replaces the
// token, unpairing every device (for a lost phone).

let pairingTimer = null;

// Redraw a card that is showing, keeping whatever time it had left.
function redrawPairingCard() {
    showPairingCard(null);
}

/** Show the card for `durationMs` (0: until hidden; null: keep the current timer). */
async function showPairingCard(durationMs) {
    let info;
    try {
        info = await invoke('get_server_info');
    } catch (error) {
        console.error('Failed to read server info:', error);
        return;
    }

    let card = document.getElementById('pairing-card');
    if (!card) {
        card = document.createElement('div');
        card.id = 'pairing-card';
        document.body.appendChild(card);
    }

    const line = (className, text) => {
        const div = document.createElement('div');
        div.className = className;
        div.textContent = text;
        return div;
    };

    // Scanning the code opens the panel already paired (the token is in the link).
    // It is a data: URL from Rust, shown with <img>, so no markup is injected.
    const qr = document.createElement('img');
    qr.className = 'pairing-qr';
    qr.src = info.qr;
    qr.alt = 'QR code: scan to open the control panel';

    const details = document.createElement('div');
    details.className = 'pairing-details';

    if (info.error) {
        // The panel's server never started: an address and a QR code would lead nowhere.
        details.append(
            line('pairing-title', words.pairing_unavailable),
            line('pairing-error', info.error),
            line('pairing-hint', words.pairing_port_hint.replace('{port}', info.port))
        );
        card.replaceChildren(details);
    } else {
        details.append(
            line('pairing-title', words.pairing_title),
            line('pairing-url', info.url),
            line('pairing-label', words.pairing_or_type),
            line('pairing-token', info.token),
            line('pairing-hint', words.pairing_hint)
        );
        card.replaceChildren(qr, details);
    }
    card.classList.remove('hidden');

    if (durationMs === null) return;
    clearTimeout(pairingTimer);
    if (durationMs > 0) pairingTimer = setTimeout(() => card.classList.add('hidden'), durationMs);
}

function cardShowing() {
    const card = document.getElementById('pairing-card');
    return !!card && !card.classList.contains('hidden');
}

function togglePairingCard() {
    if (!cardShowing()) {
        showPairingCard(0);
    } else {
        clearTimeout(pairingTimer);
        document.getElementById('pairing-card').classList.add('hidden');
    }
}

// Only while the card is up, so a stray key press cannot unpair everything unseen.
async function replaceToken() {
    if (!cardShowing()) return;
    try {
        await invoke('rotate_token');
    } catch (error) {
        console.error('Failed to replace the token:', error);
    }
    showPairingCard(0);
}

document.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.key === 't' || event.key === 'T') togglePairingCard();
    if (event.key === 'r' || event.key === 'R') replaceToken();
});

// The token changed (from the control panel) or the panel's server failed to start:
// redraw a card that is showing, and show one that explains a failure.
listen('pairing-changed', async () => {
    if (cardShowing()) return redrawPairingCard();
    const info = await invoke('get_server_info').catch(() => null);
    if (info?.error) showPairingCard(0);
});

showPairingCard(30000);
