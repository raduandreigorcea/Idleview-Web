import { beforeEach, expect, it, vi } from 'vitest';
import { render, driftFor } from '../page/render.js';
import { hideIdleCursor } from '../page/cursor.js';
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
        precip_icon: 'umbrella.svg', precip_label: 'Precip', precip_value: 'Clear',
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
    expect(text('sunrise')).toBe('06:13');
    expect(text('precipitation')).toBe('Clear');
    expect(text('cloudiness')).toBe('0%');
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
});

it("writes the fixed words in the view's language", () => {
    const v = view();
    v.language = 'ro';
    v.location = null;
    v.labels = {
        current_weather: 'Vremea acum', sunrise: 'Răsărit', sunset: 'Apus', humidity: 'Umiditate',
        wind: 'Vânt', clouds: 'Nori', locating: 'Se localizează…', photo_by: 'Fotografie de', on: 'pe',
    };
    render(v);

    expect(document.documentElement.lang).toBe('ro');
    expect(document.querySelector('[data-label="sunrise"]').textContent).toBe('Răsărit');
    expect(document.querySelector('[data-label="current_weather"]').textContent).toBe('Vremea acum');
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
