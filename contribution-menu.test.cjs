const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("function toggleContributionMenu()");
const toggle = html.slice(start, html.indexOf("\n}", start) + 2);

test("les actions ajout et suppression ferment le menu avant de démarrer sur PC et GSM", () => {
    const begin = html.indexOf('document.getElementById("addPlantMenuAction").addEventListener(');
    const end = html.indexOf('\ndocument.addEventListener(', begin);
    const handlers = html.slice(begin, end);
    assert.ok(begin >= 0 && end > begin);
    for (const desktop of [false, true]) {
        const events = {}, calls = [];
        const elements = new Proxy({}, { get: (target, id) => target[id] ||= {
            style: {}, addEventListener(_, fn) { events[id] = fn; }
        } });
        const context = {
            document: { getElementById: (id) => elements[id], querySelector: () => null },
            window: { innerWidth: desktop ? 1200 : 390, matchMedia: () => ({ matches: !desktop }) },
            editMode: false, proposingPlantDeletion: false,
            prepareMobileToolbarAction: () => true, isDesktopToolbarContext: () => desktop,
            prepareDesktopToolbarAction: (action) => { calls.push(action); return true; },
            setProposalMenuOpen: (open) => calls.push(open), cancelPlantNameProposalMode() {},
            startAddingTerrainPlant: () => calls.push("started"), setPlantAddCursorMode() {},
            hidePCTerrainCrosshair() {}, applyMobileDeletionPanelAppearance() {},
            setPlantDeletionCursor: () => calls.push("started")
        };
        vm.runInNewContext(handlers, context);
        for (const [id, action] of [["addPlantMenuAction", "add"], ["deletePlantMenuAction", "delete"]]) {
            calls.length = 0;
            events[id]();
            assert.deepEqual(calls, desktop ? [action, false, "started"] : [false, "started"]);
        }
    }
});

test("Contribuer annule chaque action et rouvre le menu principal", () => {
    for (const mobile of [false, true]) {
        for (const action of ["add", "edit", "delete"]) {
            const calls = [];
            let active = action;
            const menu = { style: { display: "none" } };
            const context = {
                proposalMenu: menu,
                hasActiveDesktopToolbarAction: () => Boolean(active),
                isMobileToolbarContext: () => mobile,
                cancelMobileToolbarAction() { calls.push("mobile"); },
                cancelDesktopToolbarAction() { calls.push("desktop"); active = null; },
                setProposalMenuOpen(open) { calls.push(open); menu.style.display = open ? "block" : "none"; }
            };
            vm.runInNewContext(toggle + "\ntoggleContributionMenu();", context);
            assert.deepEqual(calls, mobile ? ["mobile", "desktop", true] : ["desktop", true]);
            assert.equal(active, null);
            assert.equal(menu.style.display, "block");
            vm.runInNewContext("toggleContributionMenu();", context);
            assert.equal(menu.style.display, "none");
            vm.runInNewContext("toggleContributionMenu();", context);
            assert.equal(menu.style.display, "block");
        }
    }
});
