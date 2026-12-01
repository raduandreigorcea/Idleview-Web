import { beforeEach, expect, it, vi } from 'vitest';
import { render, driftFor } from '../page/render.js';
import { hideIdleCursor } from '../page/cursor.js';
import { chooseSpot } from '../page/spot.js';
import html from '../page/index.html?raw';

// The shape idleview_core::View serialises to - here, the screenshot.
const view = () => ({
    time: '10:42',
    period: null,
    weekday: 'Sunday',
    date: 'Apr 26, 2026',
    location: 'Bucharest',
    weather: {
        temperature: '18 °C', sunrise: '06:13', sunset: '20:12',
        precip_icon: 'umbrella.svg', precip_label: 'Precip', precip_value: 'Clear', condition: 'Clear',
        humidity: '50%', wind: '12 km/h', clouds: '0%',
    },
    photo: null,
    show: {
        show_clock: true, show_date: true, show_weekday: true, show_location: true,
        show_temperature: true, show_sunrise_sunset: true,
        show_precipitation_cloudiness: true, show_humidity_wind: true,
    },
});

const text = (id) => document.getElementById(id).textContent;
const hidden = (selector) => document.querySelector(selector).hidden;

beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
});

it('places every field of the view', () => {
    render(view());
    expect(text('time-value')).toBe('10:42');
    expect(hidden('#time-period')).toBe(true);
    expect(text('weekday')).toBe('Sunday');
    expect(text('date-value')).toBe('Apr 26, 2026');
    expect(text('location')).toBe('Bucharest');
    expect(text('temp')).toBe('18 °C');
    expect(text('condition')).toBe('clear');
    expect(text('sunrise')).toBe('06:13');
    expect(text('cloudiness')).toBe('0%');
});

it('writes a minus sign, and mentions precipitation only while something falls', () => {
    const v = view();
    v.weather.temperature = '-6 °C';
    render(v);
    expect(text('temp')).toBe('−6 °C');
    expect(hidden('[data-metric="precipitation"]')).toBe(true);

    Object.assign(v.weather, { precip_icon: 'droplet.svg', precip_label: 'Light Rain', precip_value: '0.4 mm', condition: 'Light Rain' });
    render(v);
    expect(hidden('[data-metric="precipitation"]')).toBe(false);
    expect(document.querySelector('[data-metric="precipitation"]').textContent).toBe('Light Rain 0.4 mm');
    expect(text('condition')).toBe('light rain');

    // The amount goes with the weather words, not with the clouds.
    v.show.show_precipitation_cloudiness = false;
    render(v);
    expect(hidden('[data-metric="precipitation"]')).toBe(false);
    expect(hidden('[data-metric="cloudiness"]')).toBe(true);
    v.show.show_temperature = false;
    render(v);
    expect(hidden('[data-metric="precipitation"]')).toBe(true);
});

it('keeps German capitals mid-sentence', () => {
    const v = view();
    v.language = 'de';
    v.weather.condition = 'Leichter Regen';
    render(v);
    expect(text('condition')).toBe('Leichter Regen');
});

it('hides what the settings switch off, and the dock when it would be empty', () => {
    const v = view();
    v.period = 'PM';
    v.show.show_weekday = false;
    v.show.show_location = false;
    v.show.show_sunrise_sunset = false;
    render(v);

    expect(text('time-period')).toBe('PM');
    expect(hidden('#time-period')).toBe(false);
    expect(hidden('#weekday')).toBe(true);
    expect(hidden('#date')).toBe(false);
    expect(hidden('.location-badge')).toBe(true);
    expect(hidden('[data-metric="sunrise"]')).toBe(true);
    expect(hidden('[data-metric="wind"]')).toBe(false);

    Object.keys(v.show).forEach((key) => { if (key !== 'show_clock') v.show[key] = false; });
    render(v);
    expect(hidden('.bottom-section')).toBe(true);
    expect(hidden('#date')).toBe(true);
    expect(hidden('.deck')).toBe(true);
});

it("writes the fixed words in the view's language", () => {
    const v = view();
    v.language = 'ro';
    v.location = null;
    v.labels = {
        sunrise: 'Răsărit', sunset: 'Apus', humidity: 'Umiditate',
        wind: 'Vânt', clouds: 'Nori', locating: 'Se localizează…', photo_by: 'Fotografie de', on: 'pe',
    };
    render(v);

    expect(document.documentElement.lang).toBe('ro');
    expect(document.querySelector('[data-label="sunrise"]').textContent).toBe('Răsărit');
    expect(text('location')).toBe('Se localizează…');
});

it("keeps the page's English when a view carries no words", () => {
    render(view());
    expect(document.querySelector('[data-label="humidity"]').textContent).toBe('Humidity');
});

it('drifts the layout a few pixels each hour, never far', () => {
    const offsets = new Set();
    for (let hour = 0; hour < 24; hour++) {
        const [x, y] = driftFor(new Date(Date.UTC(2026, 3, 26, hour)));
        expect(Math.abs(x)).toBeLessThanOrEqual(8);
        expect(Math.abs(y)).toBeLessThanOrEqual(8);
        offsets.add(`${x},${y}`);
    }
    expect(offsets.size).toBeGreaterThan(4);

    render(view());
    expect(document.querySelector('.main-container').style.transform).toMatch(/^translate\(-?\d+px, -?\d+px\)$/);
});

it('hides the pointer until the mouse moves, then again once it stops', () => {
    vi.useFakeTimers();
    hideIdleCursor(document);
    expect(document.body.classList.contains('cursor-idle')).toBe(true);

    document.dispatchEvent(new MouseEvent('mousemove'));
    expect(document.body.classList.contains('cursor-idle')).toBe(false);

    vi.advanceTimersByTime(3000);
    expect(document.body.classList.contains('cursor-idle')).toBe(true);
    vi.useRealTimers();
});

// A photo as luminance: `busy` returns true where there is detail (a checkerboard).
function photo(width, height, busy, light = 0.3) {
    const lum = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            lum[y * width + x] = busy(x / width, y / height) ? ((x + y) % 2 ? 0.9 : 0.1) : light;
        }
    }
    return lum;
}

it('puts the text where the photo is calm', () => {
    // A tree in the lower half: the text goes up.
    expect(chooseSpot(photo(64, 36, (x, y) => y > 0.5), 64, 36).spot).toBe('top-left');
    // Busy everywhere but the bottom right.
    expect(chooseSpot(photo(64, 36, (x, y) => !(x > 0.4 && y > 0.45)), 64, 36).spot).toBe('bottom-right');
    // All calm: the reading side, left.
    expect(chooseSpot(photo(64, 36, () => false), 64, 36).spot).toMatch(/left$/);
});

it('writes dark on bright photos and light on dark ones', () => {
    expect(chooseSpot(photo(64, 36, () => false, 0.85), 64, 36).ink).toBe('dark');
    expect(chooseSpot(photo(64, 36, () => false, 0.2), 64, 36).ink).toBe('light');
    // A portrait screen only moves the text up and down.
    expect(chooseSpot(photo(36, 64, (x, y) => y < 0.6), 36, 64).spot).toBe('bottom-left');
});
