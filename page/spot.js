// Where the text goes on a photo, and in which colour.
//
// The text moves to the calmest part of each photo (the least detail), so it never
// sits on a tree or a skyline, and its colour follows how bright that part is.

const LANDSCAPE = {
    'top-left': [0.03, 0.6, 0.1, 0.55],
    'middle-left': [0.03, 0.6, 0.28, 0.72],
    'bottom-left': [0.03, 0.6, 0.45, 0.92],
    'top-right': [0.4, 0.97, 0.1, 0.55],
    'middle-right': [0.4, 0.97, 0.28, 0.72],
    'bottom-right': [0.4, 0.97, 0.45, 0.92],
};

const PORTRAIT = {
    'top-left': [0.03, 0.97, 0.08, 0.45],
    'middle-left': [0.03, 0.97, 0.3, 0.68],
    'bottom-left': [0.03, 0.97, 0.55, 0.92],
};

// When the photo cannot be read: bottom left, light text on a dark halo.
export const FALLBACK = { spot: 'bottom-left', ink: 'light' };

/**
 * Pick the spot from a photo's luminance (0..1, row by row, `width` x `height`, already
 * cropped as the screen shows it). Left is the reading side, so the right has to be
 * clearly calmer to win.
 */
export function chooseSpot(luminance, width, height, portrait = height > width) {
    const spots = portrait ? PORTRAIT : LANDSCAPE;
    const at = (x, y) => luminance[y * width + x];
    let best = null;

    for (const [spot, [x0, x1, y0, y1]] of Object.entries(spots)) {
        const left = Math.floor(x0 * width);
        const right = Math.min(width - 1, Math.ceil(x1 * width));
        const top = Math.floor(y0 * height);
        const bottom = Math.min(height - 1, Math.ceil(y1 * height));
        let detail = 0;
        let light = 0;
        let count = 0;
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const here = at(x, y);
                detail += Math.abs(here - at(x + 1, y)) + Math.abs(here - at(x, y + 1));
                light += here;
                count++;
            }
        }
        if (!count) continue;
        const score = detail / count + (spot.endsWith('right') ? 0.015 : 0);
        if (!best || score < best.score) best = { spot, score, light: light / count };
    }

    if (!best) return FALLBACK;
    return { spot: best.spot, ink: best.light > 0.6 ? 'dark' : 'light' };
}

// Unsplash serves any size; a tiny one is plenty to judge where the calm is.
function smallVersion(url) {
    try {
        const parsed = new URL(url);
        if (parsed.hostname !== 'images.unsplash.com') return url;
        parsed.searchParams.set('w', '96');
        parsed.searchParams.delete('h');
        parsed.searchParams.delete('dpr');
        return parsed.href;
    } catch (e) {
        return url;
    }
}

/** Read the photo at `url` (crossorigin) and pick its spot; FALLBACK when it cannot. */
export function spotFor(url, screenWidth, screenHeight) {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onerror = () => resolve(FALLBACK);
        img.onload = () => {
            try {
                // The photo is drawn "cover", like the background: crop it the same way.
                const width = 64;
                const height = Math.max(8, Math.round((width * screenHeight) / screenWidth));
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx) return resolve(FALLBACK);
                const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
                const drawnWidth = img.naturalWidth * scale;
                const drawnHeight = img.naturalHeight * scale;
                ctx.drawImage(img, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
                const { data } = ctx.getImageData(0, 0, width, height);
                const luminance = new Float32Array(width * height);
                for (let i = 0; i < luminance.length; i++) {
                    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
                    luminance[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
                }
                resolve(chooseSpot(luminance, width, height));
            } catch (e) {
                resolve(FALLBACK); // a photo from another origin without CORS
            }
        };
        img.src = smallVersion(url);
    });
}
