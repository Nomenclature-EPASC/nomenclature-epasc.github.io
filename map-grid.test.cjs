const test = require("node:test");
const assert = require("node:assert/strict");
const { gridLayout } = require("./map-grid.js");

test("quadrillage de 1 m adapté au zoom", () => {
    for (const scale of [1.5, 2, 10]) {
        const layout = gridLayout(true, 25, scale, { x: 180, y: 240 }, 1.5);
        assert.equal(layout.spacing, 25 * scale);
    }
});

test("le centre du viseur reste à l’intersection après zoom et rotation", () => {
    const fs = require("node:fs");
    const vm = require("node:vm");
    const html = fs.readFileSync("index.html", "utf8");
    const start = html.indexOf("function updatePlanGrid()");
    const code = html.slice(start, html.indexOf("\n}", start) + 2);
    const grid = { style: {} }, legend = {}, horizontal = { style: {} }, vertical = { style: {} };
    const cross = { left: 156, top: 216, width: 48, height: 48 };
    const context = {
        document: { getElementById: (id) => ({
            planMetricGrid: grid, planGridLegend: legend, planGridLegendHorizontal: horizontal,
            planGridLegendVertical: vertical, terrainAddCrosshair: { getBoundingClientRect: () => cross }
        })[id] },
        container: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
        window: { NomenclaturePlanMetric: { pixelsPerMeter: 25 }, NomenclaturePlanGrid: { gridLayout },
            innerWidth: 360, innerHeight: 800 },
        NomenclaturePlanGrid: { gridLayout }, addingTerrainPlant: true, scale: 2, latinNameZoomThreshold: 1.5
    };
    vm.runInNewContext(code + "\nupdatePlanGrid();", context);
    assert.equal(grid.style.backgroundSize, "50px 50px");
    assert.equal(grid.style.backgroundPosition, "180px 240px");
    assert.deepEqual(horizontal.style, { left: "155px", top: "183px" });
    assert.deepEqual(vertical.style, { left: "123px", top: "215px" });
    assert.doesNotMatch(html, /#planMetricGrid \{[^}]*mask-image:/);
    assert.match(html, /#planMetricGrid \{[^}]*background-position: 0 0;/);
    context.offsetX = 120; context.offsetY = -73; context.mapRotation = Math.PI / 3;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.style.backgroundSize, "50px 50px");
    assert.equal(grid.style.backgroundPosition, "180px 240px");
    context.scale = 3;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.style.backgroundSize, "75px 75px");
    assert.equal(grid.style.backgroundPosition, "180px 240px");
    cross.left = 166; cross.top = 226;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.style.backgroundPosition, "190px 250px");
    context.scale = 1.49;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.hidden, true); assert.equal(legend.hidden, true);
    context.scale = 1.5;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.hidden, false); assert.equal(legend.hidden, false);
    context.addingTerrainPlant = false;
    vm.runInNewContext("updatePlanGrid();", context);
    assert.equal(grid.hidden, true); assert.equal(legend.hidden, true);
});

test("aucun quadrillage hors ajout ou sans calibration valide", () => {
    const center = { x: 10, y: 20 };
    assert.equal(gridLayout(false, 25, 2, center, 1.5), null);
    for (const value of [null, 0, -1, NaN, Infinity]) {
        assert.equal(gridLayout(true, value, 2, center, 1.5), null);
        assert.equal(gridLayout(true, 25, value, center, 1.5), null);
    }
});
