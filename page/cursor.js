// The mouse pointer sits in the middle of a wall display forever unless something hides
// it. Hide it whenever the mouse has been still for a few seconds; any movement brings
// it back, so the page stays usable with a mouse.

const IDLE_MS = 3000;

export function hideIdleCursor(doc = document) {
    let timer = null;
    const idle = () => doc.body.classList.add('cursor-idle');
    const wake = () => {
        doc.body.classList.remove('cursor-idle');
        clearTimeout(timer);
        timer = setTimeout(idle, IDLE_MS);
    };
    doc.addEventListener('mousemove', wake, { passive: true });
    doc.addEventListener('mousedown', wake, { passive: true });
    // Hidden from the start: on a screen that just booted, nobody is holding the mouse.
    idle();
}
