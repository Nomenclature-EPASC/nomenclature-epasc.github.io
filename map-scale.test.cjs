const test = require("node:test");
const assert = require("node:assert/strict");
const { scaleBar } = require("./map-geometry.js");

test("l’échelle représente exactement la distance à chaque zoom", () => {
    for (const zoom of [0.1, 0.5, 1, 2, 8, 32]) {
        const bar = scaleBar(25, zoom, 90);
        assert.ok(bar.width <= 90);
        assert.ok(Math.abs(bar.width / (25 * zoom) - bar.meters) < 1e-10);
        const normalized = bar.meters / Math.pow(10, Math.floor(Math.log10(bar.meters)));
        assert.ok([1, 2, 5].includes(normalized));
    }
    assert.deepEqual(scaleBar(25, 1, 90), { meters: 2, width: 50 });
    assert.deepEqual(scaleBar(25, 2, 90), { meters: 1, width: 50 });
});

test("aucune barre sans calibration ou zoom valide", () => {
    for (const value of [null, 0, -1, NaN, Infinity]) {
        assert.equal(scaleBar(value, 1, 90), null);
        assert.equal(scaleBar(25, value, 90), null);
        assert.equal(scaleBar(25, 1, value), null);
    }
});

test("une échelle indisponible ne bloque pas la mise à jour de la carte", () => {
    const fs = require("node:fs");
    const vm = require("node:vm");
    const html = fs.readFileSync("index.html", "utf8");
    const scaleCode = html.slice(html.indexOf("function updateMapScale()"), html.indexOf('window.addEventListener("nomenclature-plan-metric-changed"'));
    const mapStart = html.indexOf("function updateMap()");
    const mapCode = html.slice(mapStart, html.indexOf("\n}", mapStart) + 2);
    assert.ok(scaleCode.includes("catch") && mapCode.includes("updateMapScale()"));
    for (const geometry of [{}, { scaleBar() { throw new Error("Échelle indisponible"); } }]) {
        const element = {};
        const style = { setProperty() {} };
        const context = {
            document: { getElementById(id) { return id === "mapScale" ? element : null; } },
            window: { NomenclaturePlanMetric: { pixelsPerMeter: 25 } },
            mapGeometry: geometry, container: { clientWidth: 400 }, scale: 1, offsetX: 0, offsetY: 0, mapRotation: 0,
            distanceMeasurement: null,
            map: { style }, markers: { style }, mapCompass: { style }, hidePlantInfo() {},
            refreshLatinNamesControl() {}, updatePlanGrid() {}, console: { warn() {} }
        };
        vm.runInNewContext(scaleCode + "\n" + mapCode + "\nupdateMap();", context);
        assert.equal(element.hidden, true);
        assert.match(style.transform, /scale\(1\)/);
    }
});
