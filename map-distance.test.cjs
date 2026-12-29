const test = require("node:test");
const assert = require("node:assert/strict");
const { createHoldMeasure, distanceMeters } = require("./map-distance.js");
const geometry = require("./map-geometry.js");

function harness(delay = 500) {
    let time = 0, pending = null, view = "initial";
    const shown = [], hidden = [];
    const hold = createHoldMeasure({
        delay, tolerance: 6, now: () => time, viewKey: () => view,
        schedule(fn, ms) { pending = { fn, at: time + ms }; return pending; },
        unschedule(id) { if (pending === id) pending = null; },
        show(pair) { shown.push(pair); return true; }, hide() { hidden.push(true); }
    });
    function advance(ms) {
        time += ms;
        if (pending && time >= pending.at) { const fn = pending.fn; pending = null; fn(); }
    }
    return { hold, advance, shown, hidden, changeView() { view = "zoom"; hold.viewChanged(); } };
}
const pair = (dx = 0) => [
    { identifier: 1, clientX: 20 + dx, clientY: 30 },
    { identifier: 2, clientX: 120, clientY: 30 }
];
function start(h) { h.hold.start(pair().slice(0, 1)); h.hold.start(pair()); }

test("maintien obligatoire de 500 ms et tolérance avant affichage", () => {
    const h = harness(); start(h);
    h.advance(300); h.hold.move(pair(4));
    h.advance(199); assert.equal(h.shown.length, 0);
    h.advance(1); assert.equal(h.shown.length, 1);
    h.hold.move(pair(4)); assert.equal(h.hidden.length, 0);
    h.hold.move(pair(4.1)); assert.equal(h.hidden.length, 0);
    h.changeView(); assert.equal(h.hidden.length, 1);
    h.advance(1000); assert.equal(h.shown.length, 1);
});

test("un pincement ou déplacement avant le délai ne déclenche rien", () => {
    const h = harness(); start(h);
    h.hold.move(pair(7)); h.hold.move(pair()); h.advance(1000);
    assert.equal(h.shown.length, 0);
    h.hold.end([]); start(h); h.hold.end(pair().slice(0, 1)); h.advance(1000);
    assert.equal(h.shown.length, 0);
});

test("la mesure reste après retrait et disparaît au changement de vue", () => {
    const h = harness(); start(h); h.advance(500);
    h.hold.end(pair().slice(0, 1)); assert.equal(h.hidden.length, 0);
    h.hold.end([]); assert.equal(h.hidden.length, 0);
    h.changeView(); assert.equal(h.hidden.length, 1);
});

test("une nouvelle mesure remplace la précédente après un nouveau maintien", () => {
    const h = harness(); start(h); h.advance(500); h.hold.end([]);
    h.hold.start(pair(10).slice(0, 1)); h.hold.start(pair(10));
    h.advance(499); assert.equal(h.shown.length, 1);
    h.advance(1); assert.equal(h.shown.length, 2);
    assert.equal(h.shown[1][0].x, 30);
    h.hold.end([]); assert.equal(h.hidden.length, 0);
    h.changeView(); assert.equal(h.hidden.length, 1);
});

test("un appui ferme la mesure une seule fois", () => {
    const h = harness(); start(h); h.advance(500); h.hold.end([]);
    h.hold.dismiss(); h.hold.dismiss(); h.changeView();
    assert.equal(h.hidden.length, 1);
    start(h); h.advance(500);
    assert.equal(h.shown.length, 2);
});

test("distance native indépendante du zoom et de la rotation", () => {
    for (const scale of [0.1, 0.5, 1, 3, 10]) {
        const view = { x: 25, y: -40, scale, rotation: 0.7 };
        const a = { x: 10, y: 20 }, b = { x: 40, y: 60 };
        const actual = distanceMeters(geometry.unproject(geometry.project(a, view), view),
            geometry.unproject(geometry.project(b, view), view), 25);
        assert.ok(Math.abs(actual - 2) < 1e-10);
    }
    assert.equal(distanceMeters({ x: 0, y: 0 }, { x: 1, y: 1 }, null), null);
});

test("le délai configurable reste entre 500 et 1000 ms", () => {
    const a = harness(100), b = harness(2000); start(a); start(b);
    a.advance(499); b.advance(999);
    assert.equal(a.shown.length, 0); assert.equal(b.shown.length, 0);
    a.advance(1); b.advance(1);
    assert.equal(a.shown.length, 1); assert.equal(b.shown.length, 1);
});
