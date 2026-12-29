// Aperçu local hors ligne. Lance Edge en mode sans fenêtre avec des données simulées.
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const root = __dirname;
const edge = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const output = fs.mkdtempSync(path.join(os.tmpdir(), "nomenclature-preview-"));
const plants = [
    { id: 1, x: 350, y: 350, "Nom français": "Érable", "Nom latin": "Acer", a_connaitre: true },
    { id: 2, x: 600, y: 450, "Nom français": "Chêne", "Nom latin": "Quercus" },
    { id: 3, x: 800, y: 550, "Nom français": "Hêtre", "Nom latin": "Fagus" }
];
function offlinePreview() {
    const nativeFetch = window.fetch.bind(window);
    const plants = __PLANTS__;
    window.previewWrites = [];
    window.fetch = function(input, options) {
        const url = new URL(typeof input === "string" ? input : input.url, location.href);
        if (url.origin !== location.origin) {
            return Promise.resolve(new Response(JSON.stringify(url.pathname.endsWith("/numeros") ? plants : []),
                { status: 200, headers: { "Content-Type": "application/json" } }));
        }
        return nativeFetch(input, options);
    };
    window.supabase = { createClient(url) {
        const result = { data: [], error: null };
        function query() {
            return new Proxy({}, { get(_, key) {
                if (key === "then") return (resolve) => resolve(result);
                if (key === "maybeSingle" || key === "single") return async () => ({ data: null, error: null });
                if (key === "insert" || key === "upsert" || key === "delete" || key === "update") return (value) => {
                    window.previewWrites.push({ operation: key, value }); return query();
                };
                return () => query();
            } });
        }
        return { supabaseUrl: url, from: query, rpc: async () => ({ data: false, error: null }),
            auth: { getUser: async () => ({ data: { user: null }, error: null }),
                getSession: async () => ({ data: { session: null }, error: null }),
                signOut: async () => ({ error: null }) } };
    } };
    window.addEventListener("error", (event) => {
        (window.previewErrors ||= []).push(event.message);
    });
    document.addEventListener("DOMContentLoaded", () => setTimeout(async () => {
        const install = document.getElementById("pwaInstallPrompt");
        if (install) install.style.display = "none";
        if (typeof resetView === "function" && document.getElementById("plan").naturalWidth) resetView();
        const rect = (id) => {
            const el = document.getElementById(id);
            const r = el.getBoundingClientRect();
            return { display: getComputedStyle(el).display, x: r.x, y: r.y, width: r.width, height: r.height };
        };
        const report = { width: innerWidth, height: innerHeight, desktop: !!window.NomenclatureDesktopLayout?.matches,
            search: rect("plantSearch"), toolbar: rect("toolbar"), home: rect("desktopHomeButton"),
            mobile: rect("mobileNavigation"), map: rect("map"), errors: window.previewErrors || [] };
        const toggle = document.getElementById("addTerrainButton");
        toggle.click();
        report.menuOpen = document.getElementById("proposalMenu").style.display;
        toggle.click();
        report.menuClosed = document.getElementById("proposalMenu").style.display;
        if (!report.desktop) {
            openDeletionConfirmation(plants[0]);
            const dialog = document.querySelector("#deletePlantConfirmation > div");
            const rect = dialog.getBoundingClientRect();
            report.mobileDelete = { width: rect.width, height: dialog.clientHeight,
                scrollHeight: dialog.scrollHeight, overflow: getComputedStyle(dialog).overflow };
            closeDeletionConfirmation();
        }
        if (report.desktop) {
            // Utilise la cible réellement présente sous le pointeur, y compris les superpositions.
            const clickAt = (x, y) => {
                const target = document.elementFromPoint(x, y);
                if (!target) throw new Error("Cible absente " + x + "," + y);
                for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
                    const EventType = type.startsWith("pointer") ? PointerEvent : MouseEvent;
                    target.dispatchEvent(new EventType(type, { bubbles: true, clientX: x, clientY: y,
                        pointerId: 1, pointerType: "mouse", button: 0 }));
                }
                return target;
            };
            const clickElement = (id) => {
                const el = document.getElementById(id), r = el.getBoundingClientRect();
                const target = clickAt(r.x + r.width / 2, r.y + r.height / 2);
                if (!el.contains(target)) throw new Error(id + " recouvert par " + target.outerHTML.slice(0, 100));
            };
            try {
                clickElement("addTerrainButton");
                report.menuItems = ["addPlantMenuAction", "proposePlantNameModificationButton", "deletePlantMenuAction"].map((id) => {
                    const label = document.querySelector("#" + id + " .mobile-proposal-label");
                    const r = label.getBoundingClientRect();
                    return { x: r.x, color: getComputedStyle(label).color };
                });
                clickElement("addPlantMenuAction");
                const map = document.getElementById("map-container").getBoundingClientRect();
                const mapTarget = document.elementFromPoint(map.x + map.width * .45, map.y + map.height * .55);
                report.addCursor = getComputedStyle(mapTarget).cursor;
                clickAt(map.x + map.width * .45, map.y + map.height * .55);
                await new Promise((resolve) => setTimeout(resolve, 150));
                report.addForm = getComputedStyle(document.getElementById("terrainForm")).display;
                document.getElementById("terrainFrenchInput").value = "Test français";
                document.getElementById("terrainLatinInput").value = "Test latin";
                clickElement("terrainSendButton");
                await new Promise((resolve) => setTimeout(resolve, 100));
                report.addClosed = getComputedStyle(document.getElementById("terrainForm")).display;
                const confirmation = document.getElementById("proposalSentMessage");
                if (confirmation) confirmation.style.display = "none";
                clickElement("addTerrainButton");
                clickElement("deletePlantMenuAction");
                const marker = document.querySelector('.marker[data-id="1"]');
                if (!marker) throw new Error("Marqueur de test absent");
                const mr = marker.getBoundingClientRect();
                report.deleteCursor = getComputedStyle(document.elementFromPoint(mr.x + mr.width / 2, mr.y + mr.height / 2)).cursor;
                clickAt(mr.x + mr.width / 2, mr.y + mr.height / 2);
                report.deleteDialog = getComputedStyle(document.getElementById("deletePlantConfirmation")).display;
                const dialog = document.querySelector("#deletePlantConfirmation > div");
                report.deleteSize = { width: dialog.clientWidth, height: dialog.clientHeight,
                    scrollHeight: dialog.scrollHeight, overflow: getComputedStyle(dialog).overflow };
                clickElement("confirmDeletePlantProposal");
                await new Promise((resolve) => setTimeout(resolve, 50));
                report.writes = window.previewWrites;
            } catch (error) { report.interactionError = error.message; }
            document.getElementById("desktopRankingButton").click();
            report.rankingOpened = document.getElementById("mobileRankingDialog").open;
            document.getElementById("mobileRankingClose").click();
            document.getElementById("desktopShareButton").click();
            report.shareOpened = document.getElementById("qrOverlay").style.display;
            document.getElementById("qrOverlay").click();
        }
        const search = document.getElementById("searchInput");
        search.value = "érable";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        report.searchResults = document.querySelectorAll(".plant-search-result").length;
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        await nativeFetch("/report", { method: "POST", body: JSON.stringify(report) });
    }, 1200));
}
const preview = "(" + offlinePreview.toString().replace("__PLANTS__", JSON.stringify(plants)) + ")();";
let received;
const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/frame") {
        const width = Number(url.searchParams.get("width")), height = Number(url.searchParams.get("height"));
        res.setHeader("Content-Type", "text/html");
        res.end('<!doctype html><html><body style="margin:0"><iframe style="display:block;border:0;width:' + width +
            'px;height:' + height + 'px" src="/?preview=frame' + (url.searchParams.has("baseline") ? "&baseline=1" : "") + '"></iframe></body></html>');
        return;
    }
    if (url.pathname === "/report" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => { body += chunk; });
        req.on("end", () => { received = JSON.parse(body); res.end("ok"); });
        return;
    }
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    if (path.dirname(file) !== root || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    const ext = path.extname(file);
    res.setHeader("Content-Type", ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" })[ext] || "application/octet-stream");
    res.setHeader("Content-Security-Policy", "default-src 'self' data:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; worker-src 'none'");
    if (ext === ".html") {
        let html = fs.readFileSync(file, "utf8")
            .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script>/, "<script>" + preview + "</script>")
            .replace(/if \("serviceWorker" in navigator\)/g, "if (false)");
        if (url.searchParams.has("baseline")) {
            html = html.replace('<script src="./desktop-interface.js"></script>', "")
                .replace('<link rel="stylesheet" href="./desktop-interface.css">', '<style>.desktop-nav-button{display:none}</style>');
        }
        res.end(html);
    } else res.end(fs.readFileSync(file));
});
async function main() {
    assert.ok(fs.existsSync(edge), "Edge introuvable. Définir EDGE_PATH.");
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    try {
        let mobileReference, mobileScreenshot;
        for (const [name, width, height, baseline, frame] of [
            ["pc", 1366, 768, false, false], ["pc-etroit", 1024, 768, false, false],
            ["gsm-320", 320, 740, false, true], ["gsm-390", 390, 844, false, true],
            ["gsm-reference", 390, 844, true, true], ["gsm-430", 430, 932, false, true]
        ]) {
            received = null;
            const profile = path.join(output, "profile-" + name);
            const screenshot = path.join(output, name + ".png");
            const args = ["--headless=new", "--disable-gpu", "--disable-background-networking", "--disable-sync",
                "--disable-extensions", "--no-first-run", "--no-default-browser-check",
                "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--user-data-dir=" + profile,
                "--window-size=" + (frame ? 600 : width) + "," + (frame ? height + 40 : height),
                "--virtual-time-budget=3000", "--screenshot=" + screenshot,
                "http://127.0.0.1:" + port + (frame ? "/frame?width=" + width + "&height=" + height : "/?preview=" + name) +
                    (baseline ? "&baseline=1" : "")];
            await new Promise((resolve, reject) => {
                const child = spawn(edge, args, { stdio: "ignore", windowsHide: true });
                const timeout = setTimeout(() => { child.kill(); reject(new Error("Délai Edge dépassé")); }, 30000);
                child.on("error", reject);
                child.on("exit", (code) => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error("Edge : " + code)); });
            });
            assert.ok(received, "Rapport absent : " + name);
            assert.deepEqual(received.errors, []);
            assert.equal(received.menuOpen, "block");
            assert.equal(received.menuClosed, "none");
            assert.ok(received.searchResults > 0, "Recherche indisponible : " + name);
            assert.equal(received.desktop, !frame);
            if (frame) {
                assert.equal(received.width, width);
                assert.equal(received.mobile.display, "grid");
                assert.equal(received.mobileDelete.overflow, "visible");
                assert.equal(received.mobileDelete.height, received.mobileDelete.scrollHeight);
                assert.ok(received.mobileDelete.width <= width - 24);
                if (name === "gsm-390") { mobileReference = received; mobileScreenshot = screenshot; }
                if (baseline) {
                    assert.deepEqual(received, mobileReference, "Différence de géométrie GSM");
                    assert.deepEqual(fs.readFileSync(screenshot), fs.readFileSync(mobileScreenshot), "Différence visuelle GSM");
                }
            } else {
                assert.equal(received.home.display, "flex");
                assert.equal(received.interactionError, undefined);
                assert.equal(received.addCursor, "crosshair");
                assert.equal(received.deleteCursor, "crosshair");
                assert.equal(received.addForm, "block");
                assert.equal(received.addClosed, "none");
                assert.equal(received.deleteDialog, "flex");
                assert.equal(new Set(received.menuItems.map((item) => item.x)).size, 1);
                assert.equal(new Set(received.menuItems.map((item) => item.color)).size, 1);
                assert.equal(received.deleteSize.overflow, "visible");
                assert.equal(received.deleteSize.height, received.deleteSize.scrollHeight);
                assert.equal(received.writes.length, 2);
                assert.equal(received.writes[0].value.nom_francais, "Test français");
                assert.equal(received.writes[1].value.numero_id, 1);
                assert.equal(received.rankingOpened, true);
                assert.equal(received.shareOpened, "flex");
                assert.ok(received.search.x + received.search.width < received.toolbar.x, "Chevauchement PC");
            }
            console.log(name, JSON.stringify(received));
        }
        console.log("Captures locales :", output);
    } finally { server.close(); }
}
main().catch((error) => { console.error(error); server.close(); process.exitCode = 1; });
