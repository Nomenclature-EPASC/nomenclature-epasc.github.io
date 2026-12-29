const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("desktop-interface.js", "utf8");
const mobileSource = fs.readFileSync("mobile-navigation.js", "utf8");
const css = fs.readFileSync("desktop-interface.css", "utf8");

test("la présentation PC inclut les hybrides disposant d’un pointeur précis", () => {
    let query;
    const buttons = {};
    for (const id of ["desktopHomeButton", "desktopRankingButton", "desktopShareButton"]) {
        buttons[id] = { addEventListener(_, fn) { this.click = fn; } };
    }
    const called = [];
    for (const id of ["mobileNavHome", "mobileNavRanking", "qrShareButton"]) {
        buttons[id] = { click() { called.push(id); } };
    }
    const layout = { matches: true };
    const context = { window: { matchMedia(q) { query = q; return layout; } },
        document: { getElementById: (id) => buttons[id], addEventListener(_, fn) { fn(); } } };
    vm.runInNewContext(source, context);
    assert.equal(query, "(min-width: 960px) and (any-pointer: fine)");
    assert.ok(css.includes("@media " + query));
    buttons.desktopHomeButton.click();
    buttons.desktopRankingButton.click();
    buttons.desktopShareButton.click();
    assert.deepEqual(called, ["mobileNavHome", "mobileNavRanking", "qrShareButton"]);
});

test("un grand écran hybride garde la navigation PC même avec un pointeur principal tactile", () => {
    const start = mobileSource.indexOf("function updateLayout()");
    const update = mobileSource.slice(start, mobileSource.indexOf("\n    }", start) + 6);
    for (const [mobile, desktop, expected] of [[true, false, "mobile"], [true, true, "desktop"], [false, true, "desktop"]]) {
        const calls = [];
        const context = {
            media: { matches: mobile }, window: { NomenclatureDesktopLayout: { matches: desktop } },
            contribution: {}, toggle: { classList: { add() {}, remove() {} } },
            originalPlace: { after() { calls.push("desktop"); } },
            document: { getElementById() { return { append() { calls.push("mobile"); } }; },
                body: { classList: { add() {}, remove() {} } } }
        };
        vm.runInNewContext(update + "\nupdateLayout();", context);
        assert.deepEqual(calls, [expected]);
    }
});
