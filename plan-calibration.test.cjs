const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const calibration = require("./plan-calibration.js");

const hash = "a".repeat(64);
const identity = { width: 1000, height: 800, sha256: hash };
const references = [0, 1, 2].map((i) => ({
    a: { x: 10, y: 20 + i * 50 }, b: { x: 110, y: 20 + i * 50 }, meters: i === 2 ? 40 : 4
}));
function fixture(revisionNumber) {
    return calibration.createCalibration(references, 1000, 800, "revision-" + revisionNumber,
        "2026-01-01T10:00:00.000Z", {
            planSha256: hash, revisionNumber, modifiedAt: "2026-01-02T10:00:00.000Z"
        });
}

test("une révision distante plus récente prévaut sur la copie locale", () => {
    const local = fixture(2), shared = fixture(3);
    assert.equal(calibration.preferCandidate(local, shared), shared);
});
test("une copie ancienne ou une révision égale ne remplace pas la mémoire", () => {
    const memory = fixture(4), local = fixture(2);
    assert.equal(calibration.selectFallback(memory, local, null), memory);
    assert.equal(calibration.preferCandidate(memory, fixture(4)), memory);
});
test("après un échec réseau, la calibration valide en mémoire est conservée", async () => {
    const memory = fixture(5);
    const loaded = await Promise.reject(new Error("offline")).catch(() =>
        calibration.selectFallback(memory, fixture(2), fixture(3)));
    assert.equal(loaded, memory);
});
test("aller-retour du rapport complet et des trois références, y compris atypiques", () => {
    const original = fixture(1);
    original.calibrationReport.extra = { note: "conserver" };
    const row = calibration.calibrationRow(original, "example");
    const restored = calibration.normalizeCalibration(calibration.calibrationFromRow(row), identity);
    assert.deepEqual(restored, original);
    assert.equal(restored.references.length, 3);
    assert.equal(restored.calibrationReport.references[2].excluded, true);
    assert.notEqual(restored.calibratedAt, restored.modifiedAt);
});
test("les versions absentes ou incompatibles sont refusées", () => {
    const row = calibration.calibrationRow(fixture(1), "example");
    row.calibration_report.version = 99;
    assert.throws(() => calibration.normalizeCalibration(calibration.calibrationFromRow(row), identity));
    delete row.calibration_report.version;
    assert.throws(() => calibration.calibrationFromRow(row));
    assert.throws(() => calibration.normalizeCalibration({ ...fixture(1), version: 2 }, identity));
});
test("un plan remplacé à nom et dimensions identiques est détecté par SHA-256", async () => {
    const bytes = await readFile(calibration.planFile);
    const originalHash = await calibration.sha256Hex(bytes, webcrypto);
    const changedHash = await calibration.sha256Hex(Buffer.concat([bytes, Buffer.from([1])]), webcrypto);
    assert.notEqual(originalHash, changedHash);
    const config = calibration.createCalibration(references, 1000, 800, "image-test",
        "2026-01-01T10:00:00.000Z", {
            planSha256: originalHash, revisionNumber: 1, modifiedAt: "2026-01-02T10:00:00.000Z"
        });
    assert.doesNotThrow(() => calibration.normalizeCalibration(config, { ...identity, sha256: originalHash }));
    assert.throws(() => calibration.normalizeCalibration(config, { ...identity, sha256: changedHash }));
});
test("SHA-256 fonctionne sans Web Crypto, y compris sur plusieurs blocs", async () => {
    const { createHash } = require("node:crypto");
    for (const bytes of [Buffer.alloc(0), Buffer.from("abc"), Buffer.alloc(55, 1),
        Buffer.alloc(56, 2), Buffer.alloc(64, 3), await readFile(calibration.planFile)]) {
        const expected = createHash("sha256").update(bytes).digest("hex");
        assert.equal(await calibration.sha256Hex(bytes, undefined), expected);
        assert.equal(await calibration.sha256Hex(bytes, { subtle: { digest: async () => { throw new Error("unavailable"); } } }), expected);
    }
});
test("aucune calibration valide n’est inventée", () => {
    assert.equal(calibration.selectFallback(null, null, null), null);
    const empty = { version: 2, plan: calibration.planFile, references: [] };
    assert.equal(calibration.normalizeCalibration(empty, identity).pixelsPerMeter, null);
    assert.throws(() => calibration.normalizeCalibration({ ...fixture(1), references: [] ,
        version: 99 }, identity));
    assert.throws(() => calibration.normalizeCalibration({ ...fixture(1), planSha256: undefined }, identity));
});

test("les bigint restent exacts et les incréments sont bornés", () => {
    const large = "9007199254740993";
    assert.equal(calibration.revisionString(large, false), large);
    assert.equal(calibration.nextRevision(large), "9007199254740994");
    assert.equal(calibration.compareRevisions(fixture(large), fixture("9007199254740992")), 1);
    assert.throws(() => calibration.revisionString(9007199254740992, false));
    assert.throws(() => calibration.nextRevision("9223372036854775807"));
    for (const invalid of ["01", "-1", "1.5", "9223372036854775808", null]) {
        assert.throws(() => calibration.revisionString(invalid, true));
    }
});
test("la colonne et le rapport doivent porter la même révision exacte", () => {
    const row = calibration.calibrationRow(fixture("9007199254740993"), "example");
    assert.equal(calibration.calibrationFromRow(row).revisionNumber, "9007199254740993");
    row.revision_number = "9007199254740992";
    assert.throws(() => calibration.calibrationFromRow(row));
    row.revision_number = 9007199254740992;
    assert.throws(() => calibration.calibrationFromRow(row));
});
test("la base est figée à la création du brouillon et une panne reste inconnue", () => {
    const original = fixture(3);
    const snapshot = { number: original.revisionNumber, revision: original.revision };
    const base = calibration.baseForDraft(snapshot, original);
    const newer = fixture(4);
    assert.equal(calibration.baseForDraft(snapshot, newer), null);
    assert.equal(base, "3");
    assert.equal(calibration.baseForDraft({ number: "0", revision: null }, null), "0");
    assert.equal(calibration.baseForDraft(null, original), null);
});
test("le contrat RPC omet les métadonnées attribuées par le serveur", () => {
    const original = fixture(3);
    const draft = calibration.rpcDraft(original);
    assert.equal(draft.version, 3);
    for (const key of ["revision", "revisionNumber", "modifiedAt"]) assert.equal(key in draft, false);
    assert.equal("revision" in draft.calibrationReport, false);
    assert.equal("revisionNumber" in draft.calibrationReport, false);
    assert.deepEqual(draft.references, original.references);
    assert.equal(original.calibrationReport.revisionNumber, "3");
});
test("réponses RPC simulées : succès, conflit et réponse invalide", async () => {
    const active = fixture(3), draft = calibration.rpcDraft(active), before = JSON.stringify({ active, draft });
    const calls = [];
    const mockRpc = async (name, args) => {
        calls.push({ name, args });
        return { data: { status: "saved", calibration: calibration.calibrationRow(fixture("9007199254740993"), "example") } };
    };
    const response = await mockRpc("save_plan_calibration", { p_calibration: draft, p_base_revision_number: "3" });
    const result = calibration.rpcResult(response.data, identity, "3");
    assert.equal(result.calibration.revisionNumber, "9007199254740993");
    assert.equal(calls[0].args.p_base_revision_number, "3");
    assert.deepEqual(calibration.rpcResult({ status: "conflict", current_revision_number: "4" }, identity, "3"),
        { status: "conflict", currentRevision: "4" });
    assert.throws(() => calibration.rpcResult({ status: "saved", calibration: {} }, identity, "3"));
    assert.throws(() => calibration.rpcResult({ status: "saved", calibration: calibration.calibrationRow(active, "example") }, identity, "3"));
    await assert.rejects(async () => { throw new Error("offline"); });
    assert.equal(JSON.stringify({ active, draft }), before);
});
test("une réponse enregistrée doit correspondre aux mesures envoyées", () => {
    const submitted = fixture(3);
    const confirmed = fixture(4);
    const row = calibration.calibrationRow(confirmed, "example");
    const result = { status: "saved", calibration: row };
    assert.equal(calibration.rpcResult(result, identity, "3", submitted).calibration.revisionNumber, "4");
    const otherReferences = references.map((ref) => ({ ...ref, b: { ...ref.b, x: ref.b.x + 1 } }));
    const other = calibration.createCalibration(otherReferences, 1000, 800, "other-r4",
        "2026-01-01T10:00:00.000Z", { planSha256: hash, revisionNumber: "4", modifiedAt: "2026-01-02T10:00:00.000Z" });
    result.calibration = calibration.calibrationRow(other, "example");
    assert.throws(() => calibration.rpcResult(result, identity, "3", submitted));
});
test("un rapport dont les résultats diffèrent des mesures est refusé", () => {
    for (const change of [
        (report) => { report.count = 3; },
        (report) => { report.metersPerPixel = 1; },
        (report) => { report.references[2].excluded = false; },
        (report) => { report.references[0].pixelsPerMeter = 999; },
        (report) => { report.references.pop(); }
    ]) {
        const config = fixture(4);
        change(config.calibrationReport);
        assert.throws(() => calibration.normalizeCalibration(config, identity));
    }
});

test("réouverture après sauvegarde, nouvelle calibration et remplacement simulés", async () => {
    const vm = require("node:vm");
    const fs = require("node:fs");
    const originalImage = fs.readFileSync(calibration.planFile);
    let image = originalImage;
    const imageHash = await calibration.sha256Hex(image, webcrypto);
    function configAt(revisionNumber) {
        return calibration.createCalibration(references, 1000, 800, "r" + revisionNumber,
            "2026-01-01T10:00:00.000Z", {
                planSha256: imageHash, revisionNumber, modifiedAt: "2026-01-02T10:00:00.000Z"
            });
    }
    let response = { data: { id: "example", ...calibration.calibrationRow(configAt(3), "example") } };
    const storage = new Map(), ids = new Map();
    class Element {
        constructor() { this.listeners = {}; this.style = {}; this.children = []; this.classList = {
            contains: () => true, toggle(name, value) { this[name] = value; }
        }; }
        set id(value) { ids.set(value, this); }
        set innerHTML(html) {
            for (const match of html.matchAll(/<\w+\b[^>]*\bid="([^"]+)"/g)) new Element().id = match[1];
        }
        append(...items) { this.children.push(...items); }
        replaceChildren(...items) { this.children = items; }
        setAttribute() {}
        addEventListener(name, fn) { this.listeners[name] = fn; }
        async fire(name, event = {}) { if (this.listeners[name]) await this.listeners[name](event); }
        querySelector() { return this.span ??= new Element(); }
        getBoundingClientRect() { return { left: 0, top: 0, right: 1000, bottom: 800 }; }
        focus() {}
        show() { this.open = true; }
        close() { this.open = false; if (this.listeners.close) this.listeners.close({}); }
    }
    for (const id of ["plan", "map", "map-container", "adminAccessControls", "proposalMenu"]) new Element().id = id;
    Object.assign(ids.get("plan"), { complete: true, naturalWidth: 1000, naturalHeight: 800 });
    const document = { body: new Element(), getElementById: (id) => ids.get(id),
        createElement: () => new Element(), createElementNS: () => new Element(), addEventListener() {} };
    const url = "https://wcdhghogvargjwsvljzy.supabase.co";
    const rpcCalls = [];
    let rpcBehavior = () => { throw new Error("RPC inattendu"); };
    const client = { supabaseUrl: url, rpc(name, args) {
        rpcCalls.push({ name, args });
        return rpcBehavior();
    }, from() {
        return { select() { return this; }, eq() { return this; }, async maybeSingle() { return response; } };
    } };
    const windowListeners = {};
    const context = { document, crypto: webcrypto, SUPABASE_URL: url, supabaseClient: client,
        localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        MutationObserver: class { observe() {} }, addEventListener(name, fn) { windowListeners[name] = fn; },
        mapPointFromClient: (x, y) => ({ x, y }), setTimeout, clearTimeout, scale: 1,
        fetch: async (path) => path === "./" + calibration.planFile
            ? { ok: true, arrayBuffer: async () => image }
            : { ok: true, json: async () => ({ version: 2, plan: calibration.planFile, references: [] }) }
    };
    context.window = context;
    context.crypto = undefined; // Simulation d’un GSM en HTTP local.
    context.confirm = () => true;
    storage.set("nomenclature.plan-calibration.v2." + calibration.planFile, JSON.stringify(configAt(3)));
    response = { error: { message: "Lecture simulée impossible" } };
    vm.runInNewContext(fs.readFileSync("plan-calibration.js", "utf8"), context);
    const open = () => ids.get("planCalibrationMenu").fire("click");
    async function fillDraft() {
        for (let i = 0; i < 3; i++) {
            await ids.get("planCalibrationList").children[i].children[1].fire("click");
            for (const x of [10, 110]) {
                const event = { pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: 20 + i * 50,
                    target: { closest: () => null }, preventDefault() {}, stopImmediatePropagation() {} };
                await ids.get("map-container").fire("pointerdown", event);
                windowListeners.pointerup(event);
            }
            await ids.get("planCalibrationConfirmPoints").fire("click");
            ids.get("planCalibrationMeters").value = i === 2 ? "40" : "4";
            await ids.get("planCalibrationMeasure").fire("submit", { preventDefault() {} });
        }
    }
    await open();
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "3");
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-review"], true);
    assert.match(ids.get("planCalibrationSaved").textContent, /^Échelle définie/);
    assert.equal(ids.has("planCalibrationExport"), false);
    await ids.get("planCalibrationNewDraft").fire("click");
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-review"], false);
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-edit"], true);
    assert.equal(ids.get("planCalibrationRemoteSave").textContent, "Sauvegarder");
    await ids.get("planCalibrationClear").fire("click");
    assert.equal(ids.get("planCalibrationRemoteSave").disabled, true);
    assert.equal(ids.get("planCalibrationList").children.length, 3);
    assert.match(ids.get("planCalibrationList").children[0].children[0].textContent, /À définir/);
    await ids.get("planCalibrationNewDraft").fire("click");
    assert.equal(ids.get("planCalibrationRemoteSave").disabled, true);
    await fillDraft();
    assert.equal(ids.get("planCalibrationRemoteSave").disabled, false);
    const save = () => ids.get("planCalibrationRemoteSave").fire("click");
    const feedback = () => ids.get("planCalibrationRemoteFeedback").textContent;
    assert.match(ids.get("planCalibrationRemoteHint").textContent, /Révision de départ inconnue/);
    await save();
    assert.match(feedback(), /Révision de départ inconnue/);
    assert.equal(rpcCalls.length, 0);
    response = { data: { id: "example", ...calibration.calibrationRow(configAt(3), "example") } };
    await ids.get("planCalibrationCheckRevision").fire("click");
    assert.match(feedback(), /Révision de départ 3 confirmée/);
    const cacheKey = [...storage.keys()][0];
    storage.set(cacheKey, JSON.stringify(configAt(1)));
    response = { error: { message: "offline" } };
    await open();
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "3");
    response = { data: { id: "example", ...calibration.calibrationRow(configAt(2), "example") } };
    await open();
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "3");
    let finish;
    rpcBehavior = () => new Promise((resolve) => { finish = resolve; });
    const pending = save();
    assert.match(feedback(), /en cours/);
    finish({ data: { status: "conflict", current_revision_number: "4" } });
    await pending;
    assert.match(feedback(), /Conflit/);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "3");
    assert.equal(rpcCalls[0].name, "save_plan_calibration");
    assert.equal(rpcCalls[0].args.p_base_revision_number, "3");
    // Un conflit ne modifie pas la base du brouillon.
    await save();
    assert.equal(rpcCalls.length, 1);
    rpcBehavior = () => ({ error: { message: "Erreur simulée" } });
    response = { data: { id: "example", ...calibration.calibrationRow(configAt(4), "example") } };
    await ids.get("planCalibrationCheckRevision").fire("click");
    assert.match(feedback(), /Révision de départ 4 confirmée/);
    await save();
    assert.match(feedback(), /Erreur simulée/);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "3");
    assert.equal(rpcCalls[1].args.p_base_revision_number, "4");
    rpcBehavior = () => ({ data: { status: "saved",
        calibration: calibration.calibrationRow(configAt(5), "example") } });
    await save();
    assert.match(feedback(), /enregistrée et confirmée/);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "5");
    // Fermer après succès, rouvrir, puis démarrer une deuxième calibration.
    await ids.get("planCalibrationCloseTop").fire("click");
    response = { data: { id: "example", ...calibration.calibrationRow(configAt(5), "example") } };
    await open();
    assert.equal(ids.get("planCalibrationDialog").open, true);
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-review"], true);
    await ids.get("planCalibrationNewDraft").fire("click");
    assert.equal(ids.get("planCalibrationRemoteSave").disabled, true);
    assert.equal(ids.get("planCalibrationList").children.length, 3);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "5");
    await fillDraft();
    rpcBehavior = () => ({ data: { status: "saved",
        calibration: calibration.calibrationRow(configAt(6), "example") } });
    await save();
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "6");
    assert.equal(rpcCalls[3].args.p_base_revision_number, "5");
    response = { data: { id: "example", ...calibration.calibrationRow(configAt(6), "example") } };
    context.confirm = () => { throw new Error("Confirmation inattendue"); };
    await ids.get("planCalibrationNewDraft").fire("click");
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-edit"], true);
    await ids.get("planCalibrationCloseTop").fire("click");
    await open();
    assert.equal(ids.get("planCalibrationDialog").open, true);
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-review"], true);
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-edit"], false);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "6");
    await ids.get("planCalibrationNewDraft").fire("click");
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-edit"], true);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "6");
    await ids.get("planCalibrationCloseTop").fire("click");
    await open();
    assert.equal(ids.get("planCalibrationDialog").classList["plan-calibration-review"], true);
    assert.equal(rpcCalls.length, 4);
    image = Buffer.concat([image, Buffer.from([1])]);
    response = { error: { message: "offline" } };
    await open();
    assert.equal(context.NomenclaturePlanMetric.pixelsPerMeter, null);
    await ids.get("planCalibrationRemoteSave").fire("click");
    assert.match(feedback(), /plan a changé/);
    assert.equal(rpcCalls.length, 4);
    image = originalImage;
    await ids.get("planCalibrationRetry").fire("click");
    assert.match(feedback(), /Plan vérifié/);
    assert.equal(context.NomenclaturePlanMetric.revisionNumber, "6");
    assert.equal(rpcCalls.length, 4);
});
