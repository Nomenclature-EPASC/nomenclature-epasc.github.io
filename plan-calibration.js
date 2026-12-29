/* Mesures métriques du plan, en pixels natifs de l’image. */
(function(root) {
    const planFile = "Plan_Nomenclature.webp";
    const testProjectUrl = "https://wcdhghogvargjwsvljzy.supabase.co";
    // Test de sauvegarde sur le projet Supabase TEST.
    const remoteWritesEnabled = true;
    const cacheKey = "nomenclature.plan-calibration.v2." + planFile;
    const formatVersion = 3;
    const algorithm = "median-mad-meters-per-pixel-v1";
    const maxRevision = 9223372036854775807n;
    // Les bigint PostgreSQL circulent en chaînes décimales dans le JSON.
    function revisionString(value, allowZero) {
        if (typeof value === "number" && !Number.isSafeInteger(value)) throw new Error("Révision numérique imprécise.");
        if (!["string", "number", "bigint"].includes(typeof value) || !/^(0|[1-9][0-9]*)$/.test(String(value))) {
            throw new Error("Révision invalide.");
        }
        const n = BigInt(value);
        if (n > maxRevision || (!allowZero && n === 0n)) throw new Error("Révision hors limites.");
        return n.toString();
    }
    function nextRevision(value) {
        return revisionString(BigInt(revisionString(value, true)) + 1n, false);
    }
    function baseForDraft(snapshot, active) {
        if (!snapshot) return null;
        if (snapshot.number === "0") return "0";
        return active && active.revision === snapshot.revision &&
            revisionString(active.revisionNumber, false) === snapshot.number ? snapshot.number : null;
    }
    function rpcDraft(config) {
        const report = clone(config.calibrationReport);
        delete report.revision;
        delete report.revisionNumber;
        return { version: config.version, plan: config.plan, width: config.width, height: config.height,
            planSha256: config.planSha256, calibratedAt: config.calibratedAt,
            pixelsPerMeter: config.pixelsPerMeter, references: clone(config.references), calibrationReport: report };
    }
    function rpcResult(result, identity, baseRevision, submitted) {
        if (!result || typeof result !== "object") throw new Error("Réponse de sauvegarde invalide.");
        if (result.status === "conflict") {
            return { status: "conflict", currentRevision: revisionString(result.current_revision_number, true) };
        }
        if (result.status !== "saved" || !result.calibration) throw new Error("Réponse de sauvegarde invalide.");
        const confirmed = normalizeCalibration(calibrationFromRow(result.calibration), identity);
        if (confirmed.references.length !== 3 || BigInt(confirmed.revisionNumber) <= BigInt(revisionString(baseRevision, true))) {
            throw new Error("Révision confirmée invalide.");
        }
        if (submitted && (confirmed.plan !== submitted.plan || confirmed.planSha256 !== submitted.planSha256 ||
            confirmed.references.some(function(ref, index) {
                const original = submitted.references[index];
                return !original || ref.a.x !== original.a.x || ref.a.y !== original.a.y ||
                    ref.b.x !== original.b.x || ref.b.y !== original.b.y || ref.meters !== original.meters;
            }))) throw new Error("La calibration confirmée diffère du brouillon envoyé.");
        return { status: "saved", calibration: confirmed };
    }
    const clone = function(value) { return JSON.parse(JSON.stringify(value)); };
    const validHash = function(value) { return typeof value === "string" && /^[a-f0-9]{64}$/.test(value); };
    const validDate = function(value) {
        return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value) &&
            Number.isFinite(Date.parse(value));
    };

    // Repli pour les navigateurs mobiles en HTTP local sans Web Crypto.
    function sha256Portable(bytes) {
        const input = ArrayBuffer.isView(bytes) ?
            new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
        const padded = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64);
        padded.set(input);
        padded[input.length] = 0x80;
        const view = new DataView(padded.buffer);
        view.setUint32(padded.length - 8, Math.floor(input.length / 0x20000000));
        view.setUint32(padded.length - 4, (input.length * 8) >>> 0);
        const k = [
            0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
        ];
        const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        const w = new Uint32Array(64);
        const rotate = (x, n) => (x >>> n) | (x << (32 - n));
        for (let offset = 0; offset < padded.length; offset += 64) {
            for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
            for (let i = 16; i < 64; i++) {
                const x = w[i - 15], y = w[i - 2];
                w[i] = (w[i - 16] + (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) +
                    w[i - 7] + (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10))) >>> 0;
            }
            let [a,b,c,d,e,f,g,j] = h;
            for (let i = 0; i < 64; i++) {
                const t1 = (j + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) +
                    ((e & f) ^ (~e & g)) + k[i] + w[i]) >>> 0;
                const t2 = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) +
                    ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
                j = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            const block = [a,b,c,d,e,f,g,j];
            for (let i = 0; i < 8; i++) h[i] = (h[i] + block[i]) >>> 0;
        }
        return h.map(function(word) { return word.toString(16).padStart(8, "0"); }).join("");
    }
    async function sha256Hex(bytes, cryptoApi) {
        if (cryptoApi && cryptoApi.subtle) {
            try {
                const digest = await cryptoApi.subtle.digest("SHA-256", bytes);
                return Array.from(new Uint8Array(digest), function(byte) { return byte.toString(16).padStart(2, "0"); }).join("");
            } catch (_) { /* Certains navigateurs refusent Web Crypto en HTTP local. */ }
        }
        return sha256Portable(bytes);
    }
    // Les numéros doivent être attribués de manière monotone par le stockage partagé.
    function compareRevisions(a, b) {
        try {
            const x = BigInt(revisionString(a.revisionNumber, false)), y = BigInt(revisionString(b.revisionNumber, false));
            return x > y ? 1 : x < y ? -1 : 0;
        } catch (_) { return null; }
    }
    function preferCandidate(current, candidate) {
        if (!current) return candidate;
        if (!candidate) return current;
        const order = compareRevisions(candidate, current);
        // Une égalité ou une révision inconnue ne suffit pas à remplacer une copie active.
        return order === 1 ? candidate : current;
    }
    function selectFallback(memory, cached, file) {
        if (memory && memory.references.length === 3) return memory;
        const validCache = cached && cached.references.length === 3 ? cached : null;
        const validFile = file && file.references.length === 3 ? file : null;
        return preferCandidate(validCache, validFile);
    }

    function testClient(url, client) {
        if (url !== testProjectUrl || !client || client.supabaseUrl !== testProjectUrl) {
            throw new Error("Configuration Supabase TEST indisponible ou différente du projet attendu.");
        }
        return client;
    }
    function calibrationRow(config, actorId) {
        if (!config.calibrationReport) throw new Error("Rapport de calibration manquant.");
        return {
            plan: config.plan, width: config.width, height: config.height,
            reference_data: clone(config.references), pixels_per_meter: config.pixelsPerMeter,
            calibration_report: clone(config.calibrationReport),
            calibrated_at: config.calibratedAt, updated_at: config.modifiedAt,
            calibrated_by: actorId, revision_number: revisionString(config.revisionNumber, false)
        };
    }
    function calibrationFromRow(row) {
        const report = row.calibration_report && clone(row.calibration_report);
        if (!report || !Number.isInteger(report.version)) throw new Error("Version du rapport distant absente.");
        const number = revisionString(row.revision_number, false);
        if (number !== revisionString(report.revisionNumber, false)) throw new Error("Révisions de la ligne et du rapport différentes.");
        return { version: report.version, plan: row.plan, width: row.width, height: row.height,
            planSha256: report.planSha256, revision: report.revision, revisionNumber: number,
            calibratedAt: row.calibrated_at, modifiedAt: row.updated_at, pixelsPerMeter: row.pixels_per_meter,
            references: clone(row.reference_data), calibrationReport: report };
    }
    function median(values) {
        const sorted = values.slice().sort(function(a, b) { return a - b; });
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
    function evaluate(references) {
        const rows = references.map(function(ref) {
            const pixels = Math.hypot(ref.b.x - ref.a.x, ref.b.y - ref.a.y);
            return { ref: ref, pixels: pixels, ratio: ref.meters / pixels, excluded: false };
        }).filter(function(row) { return row.pixels > 0 && Number.isFinite(row.ratio) && row.ratio > 0; });
        if (!rows.length) return { rows: rows, metersPerPixel: null, pixelsPerMeter: null, count: 0 };
        const center = median(rows.map(function(row) { return row.ratio; }));
        const mad = median(rows.map(function(row) { return Math.abs(row.ratio - center); }));
        const tolerance = Math.max(0.05 * center, 3 * 1.4826 * mad);
        if (rows.length >= 3) rows.forEach(function(row) {
            row.excluded = Math.abs(row.ratio - center) > tolerance;
        });
        const kept = rows.filter(function(row) { return !row.excluded; });
        const mean = kept.reduce(function(sum, row) { return sum + row.ratio; }, 0) / kept.length;
        return { rows: rows, metersPerPixel: mean, pixelsPerMeter: 1 / mean, count: kept.length };
    }
    function validReference(ref, width, height) {
        function validPoint(p) {
            return p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
                p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height;
        }
        return ref && validPoint(ref.a) && validPoint(ref.b) && Number.isFinite(ref.meters) &&
            ref.meters > 0 && Math.hypot(ref.b.x - ref.a.x, ref.b.y - ref.a.y) > 0;
    }
    function createCalibration(references, width, height, revision, calibratedAt, metadata) {
        if (references.length !== 3 || !references.every(function(ref) { return validReference(ref, width, height); })) {
            throw new Error("Trois références complètes sont nécessaires.");
        }
        const result = evaluate(references);
        if (!Number.isFinite(result.pixelsPerMeter) || result.pixelsPerMeter <= 0) {
            throw new Error("Échelle calculée invalide.");
        }
        if (!metadata || !validHash(metadata.planSha256) || !validDate(metadata.modifiedAt) || !validDate(calibratedAt) ||
            typeof revision !== "string" || !revision) throw new Error("Métadonnées de calibration invalides.");
        const revisionNumber = revisionString(metadata.revisionNumber, false);
        return { version: formatVersion, plan: planFile, width: width, height: height, revision: revision,
            revisionNumber: revisionNumber, planSha256: metadata.planSha256,
            calibratedAt: calibratedAt, modifiedAt: metadata.modifiedAt, pixelsPerMeter: result.pixelsPerMeter,
            calibrationReport: { version: formatVersion, revision: revision, revisionNumber: revisionNumber,
                planSha256: metadata.planSha256, algorithm: algorithm, metersPerPixel: result.metersPerPixel,
                count: result.count, references: result.rows.map(function(row, index) {
                    return { index: index, pixelsPerMeter: 1 / row.ratio, excluded: row.excluded };
                }) },
            references: references.map(function(ref) {
                return { a: { x: ref.a.x, y: ref.a.y }, b: { x: ref.b.x, y: ref.b.y },
                    meters: ref.meters, pixels: Math.hypot(ref.b.x - ref.a.x, ref.b.y - ref.a.y) };
            }) };
    }
    function normalizeCalibration(config, identity) {
        if (!config || ![1, 2, formatVersion].includes(config.version) || config.plan !== planFile || !Array.isArray(config.references)) {
            throw new Error("Format de calibration incompatible.");
        }
        // Les anciens fichiers vides restent utilisables comme état non calibré.
        if (!config.references.length) return Object.assign({}, clone(config), { pixelsPerMeter: null });
        if (config.version !== formatVersion || !validHash(config.planSha256)) {
            throw new Error("Calibration ancienne sans empreinte vérifiable. Une nouvelle calibration est nécessaire.");
        }
        if (!identity || !validHash(identity.sha256) || config.planSha256 !== identity.sha256 ||
            config.width !== identity.width || config.height !== identity.height) {
            throw new Error("La calibration ne correspond pas au fichier du plan actuel.");
        }
        if (config.references.length !== 3 || !config.references.every(function(ref) { return validReference(ref, identity.width, identity.height); })) {
            throw new Error("Trois références complètes sont nécessaires.");
        }
        config.references.forEach(function(ref) {
            const expected = Math.hypot(ref.b.x - ref.a.x, ref.b.y - ref.a.y);
            if (!Number.isFinite(ref.pixels) || Math.abs(ref.pixels - expected) > Math.max(1e-8, expected * 1e-10)) {
                throw new Error("Une distance en pixels ne correspond pas à ses coordonnées.");
            }
        });
        const evaluation = evaluate(config.references);
        const ratio = evaluation.pixelsPerMeter;
        const report = config.calibrationReport;
        if (!Number.isFinite(config.pixelsPerMeter) || config.pixelsPerMeter <= 0 || !Number.isFinite(ratio) ||
            Math.abs(config.pixelsPerMeter - ratio) > Math.max(1e-8, ratio * 1e-10) ||
            !validDate(config.calibratedAt) || !validDate(config.modifiedAt) ||
            typeof config.revision !== "string" || !config.revision ||
            !report || report.version !== config.version || report.revision !== config.revision ||
            revisionString(report.revisionNumber, false) !== revisionString(config.revisionNumber, false) ||
            report.planSha256 !== config.planSha256 || report.algorithm !== algorithm) {
            throw new Error("Métadonnées ou rapport de calibration incompatibles.");
        }
        function closeNumber(actual, expected) {
            return Number.isFinite(actual) && Number.isFinite(expected) &&
                Math.abs(actual - expected) <= Math.max(1e-8, Math.abs(expected) * 1e-10);
        }
        if (!closeNumber(report.metersPerPixel, evaluation.metersPerPixel) || report.count !== evaluation.count ||
            !Array.isArray(report.references) || report.references.length !== evaluation.rows.length ||
            report.references.some(function(row, index) {
                const expected = evaluation.rows[index];
                return !row || row.index !== index || row.excluded !== expected.excluded ||
                    !closeNumber(row.pixelsPerMeter, 1 / expected.ratio);
            })) throw new Error("Le rapport détaillé ne correspond pas aux références.");
        return Object.assign(clone(config), { revisionNumber: revisionString(config.revisionNumber, false) });
    }
    const api = { planFile: planFile, evaluate: evaluate, validReference: validReference, createCalibration: createCalibration,
        testClient: testClient, calibrationRow: calibrationRow, calibrationFromRow: calibrationFromRow,
        sha256Hex: sha256Hex, normalizeCalibration: normalizeCalibration, preferCandidate: preferCandidate,
        compareRevisions: compareRevisions, selectFallback: selectFallback, revisionString: revisionString,
        nextRevision: nextRevision, baseForDraft: baseForDraft, rpcDraft: rpcDraft, rpcResult: rpcResult };
    if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
    root.NomenclaturePlanCalibration = api;
    if (typeof document !== "undefined") initialize();
    function initialize() {
        // Interface définie ci-dessous.
        initializeInterface(api);
    }
    function initializeInterface(api) {
        const plan = document.getElementById("plan");
        const map = document.getElementById("map");
        const container = document.getElementById("map-container");
        const adminControls = document.getElementById("adminAccessControls");
        const menu = document.getElementById("proposalMenu");
        const entry = document.createElement("button");
        entry.id = "planCalibrationMenu";
        entry.type = "button";
        entry.setAttribute("role", "menuitem");
        entry.textContent = "Définir l’échelle du plan";
        entry.hidden = true;
        menu.append(entry);

        const dialog = document.createElement("dialog");
        dialog.id = "planCalibrationDialog";
        dialog.innerHTML =
            '<button type="button" id="planCalibrationCloseTop" aria-label="Fermer">×</button>' +
            '<h2>Définir l’échelle du plan</h2>' +
            '<p id="planCalibrationIntro">Choisissez deux points connus sur le plan, puis indiquez leur distance réelle.</p>' +
            '<p id="planCalibrationSaved"></p>' +
            '<details id="planCalibrationSavedDetails"><summary>Dernières références enregistrées</summary><ol id="planCalibrationSavedList"></ol></details>' +
            '<p id="planCalibrationSummary" aria-live="polite"></p>' +
            '<p id="planCalibrationStatus" role="status"></p>' +
            '<ol id="planCalibrationList"></ol>' +
            '<button type="button" id="planCalibrationAdd">Ajouter une référence</button>' +
            '<form id="planCalibrationMeasure" hidden>' +
            '<p id="planCalibrationDistance"></p>' +
            '<label>Distance réelle en mètres <input id="planCalibrationMeters" type="number" min="0" step="any" required></label>' +
            '<button type="submit">Valider la référence</button></form>' +
            '<div class="plan-calibration-actions">' +
            '<button type="button" id="planCalibrationClear">Recommencer</button>' +
            '<button type="button" id="planCalibrationNewDraft">Nouvelle calibration</button>' +
            '<button type="button" id="planCalibrationRemoteSave" disabled>Enregistrer</button>' +
            '<button type="button" id="planCalibrationSave">Enregistrer dans le fichier local</button>' +
            '<button type="button" id="planCalibrationClose">Fermer</button></div>' +
            '<p id="planCalibrationRemoteHint"></p>' +
            '<p id="planCalibrationRemoteFeedback" role="status" aria-live="polite"></p>' +
            '<button type="button" id="planCalibrationCheckRevision" hidden>Vérifier la révision partagée</button>' +
            '<button type="button" id="planCalibrationRetry" hidden>Réessayer le chargement</button>';
        document.body.append(dialog);
        const $ = function(id) { return document.getElementById(id); };
        const status = $("planCalibrationStatus");
        const measure = $("planCalibrationMeasure");
        const meters = $("planCalibrationMeters");
        const picker = document.createElement("div");
        picker.id = "planCalibrationPicker";
        picker.hidden = true;
        picker.innerHTML = '<span role="status"></span><button type="button" id="planCalibrationConfirmPoints">Confirmer les positions</button><button type="button" id="planCalibrationCancelPoints">Annuler</button>';
        document.body.append(picker);
        const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        overlay.id = "planCalibrationOverlay";
        overlay.setAttribute("aria-hidden", "true");
        overlay.style.display = "none";
        map.append(overlay);
        let saved = null, draft = [], points = [], picking = false, pointer = null;
        let editorOpen = false, editingIndex = -1, drag = null, dragTouchActive = false, pendingMeters = "";
        let ignoreClickUntil = 0, loading = null, saveBusy = false, loadFailed = false, loadError = "";
        let source = "Fichier local", sourceDetail = "";
        let identity = null, sharedSnapshot = null;
        let draftInitialized = false, draftBaseRevision = null, draftConflict = false, reviewingSaved = false;
        let editingSession = false, draftCommitted = false, editorRequest = 0;
        const isAdmin = function() { return adminControls.classList.contains("is-admin-mode"); };
        const number = function(n) { return n.toLocaleString("fr-BE", { maximumFractionDigits: 4 }); };
        const revision = function() {
            return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
        };
        function validateConfig(config) {
            return api.normalizeCalibration(config, identity);
        }
        async function identifyPlan() {
            let response;
            try { response = await fetch("./" + api.planFile, { cache: "no-store" }); }
            catch (_) { throw new Error("Le fichier du plan est inaccessible depuis cette page."); }
            if (!response.ok) throw new Error("Lecture du fichier du plan impossible (HTTP " + response.status + ").");
            const hash = await api.sha256Hex(await response.arrayBuffer(), root.crypto);
            return { width: plan.naturalWidth, height: plan.naturalHeight, sha256: hash };
        }
        async function readConfig() {
            const response = await fetch("./plan-scale.json?read=" + encodeURIComponent(revision()), { cache: "no-store" });
            if (!response.ok) throw new Error("Impossible de lire la configuration du plan.");
            return validateConfig(await response.json());
        }
        function sharedClient() {
            return api.testClient(typeof SUPABASE_URL === "undefined" ? null : SUPABASE_URL,
                typeof supabaseClient === "undefined" ? null : supabaseClient);
        }
        function readCache() {
            try {
                const raw = root.localStorage.getItem(cacheKey);
                const config = raw && validateConfig(JSON.parse(raw));
                return config && config.references.length === 3 ? config : null;
            } catch (_) { return null; }
        }
        function writeCache(config) {
            try { root.localStorage.setItem(cacheKey, JSON.stringify(config)); }
            catch (_) { /* Le stockage du navigateur peut être indisponible. */ }
        }
        async function readSharedConfig() {
            const client = sharedClient();
            const request = client.from("plan_calibration")
                .select("id,plan,width,height,reference_data,pixels_per_meter,calibration_report,calibrated_at,updated_at,revision_number::text")
                .eq("plan", api.planFile).maybeSingle();
            let timer;
            const timeout = new Promise(function(_, reject) {
                timer = setTimeout(function() { reject(new Error("Délai de lecture dépassé.")); }, 5000);
            });
            let response;
            try { response = await Promise.race([request, timeout]); }
            finally { clearTimeout(timer); }
            if (!response || response.error || !Object.prototype.hasOwnProperty.call(response, "data")) {
                throw new Error(response && response.error && response.error.message || "Calibration Supabase TEST indisponible.");
            }
            if (response.data === null) return null;
            const config = validateConfig(api.calibrationFromRow(response.data));
            if (config.references.length !== 3) throw new Error("Calibration partagée incomplète.");
            return config;
        }
        // Préparée uniquement pour une future activation après mise en place du stockage.
        async function saveSharedConfig(config, baseRevision) {
            if (!remoteWritesEnabled) throw new Error("Enregistrement partagé désactivé.");
            if (baseRevision === null) throw new Error("Révision de départ inconnue.");
            const valid = validateConfig(config);
            if (valid.references.length !== 3) throw new Error("Calibration incomplète.");
            const base = api.revisionString(baseRevision, true);
            const response = await sharedClient().rpc("save_plan_calibration", {
                p_calibration: api.rpcDraft(valid), p_base_revision_number: base
            });
            if (!response || response.error) {
                throw new Error(response && response.error && response.error.message || "Enregistrement partagé impossible.");
            }
            return api.rpcResult(response.data, identity, base, valid);
        }
        function loadConfig() {
            if (loading) return loading;
            loading = (async function() {
                if (plan.complete && !plan.naturalWidth) throw new Error("L’image du plan n’a pas pu être chargée.");
                if (!plan.complete || !plan.naturalWidth) {
                    await new Promise(function(resolve, reject) {
                        plan.addEventListener("load", resolve, { once: true });
                        plan.addEventListener("error", function() { reject(new Error("Plan indisponible.")); }, { once: true });
                    });
                }
                const detected = await identifyPlan();
                if (identity && identity.sha256 !== detected.sha256) {
                    saved = null;
                    throw new Error("Le fichier du plan a changé. Rechargez la page avant de recalibrer.");
                }
                identity = detected;
                if (saved && saved.references.length) {
                    try { saved = validateConfig(saved); }
                    catch (_) { saved = null; sourceDetail = "Le plan a changé. Rechargez la page avant de recalibrer."; }
                }
                try {
                    sharedSnapshot = null;
                    const shared = await readSharedConfig();
                    sharedSnapshot = shared ? { number: shared.revisionNumber, revision: shared.revision } : { number: "0", revision: null };
                    if (shared && shared.references.length === 3) {
                        const cached = readCache();
                        let current = saved && saved.references.length === 3 ? saved : null;
                        current = api.preferCandidate(current, cached);
                        const chosen = api.preferCandidate(current, shared);
                        const sameRevision = current && current.revisionNumber === shared.revisionNumber && current.revision === shared.revision;
                        if (chosen === shared || sameRevision) {
                            saved = shared;
                            source = "Supabase TEST";
                            sourceDetail = "";
                            writeCache(shared);
                        } else {
                            if (chosen !== saved) { saved = chosen; source = "Copie du navigateur"; }
                            sourceDetail = "Révision partagée antérieure ou différente. Dernière copie valide conservée.";
                        }
                    } else { throw new Error("Aucune calibration partagée disponible."); }
                } catch (_) {
                    sourceDetail = "Calibration partagée indisponible ou non définie.";
                    const memory = api.selectFallback(saved, null, null);
                    if (memory) {
                        saved = memory;
                        sourceDetail = "Dernière calibration valide conservée en mémoire.";
                    } else {
                        const cached = readCache();
                        let file = null;
                        try { file = await readConfig(); } catch (_) { /* La copie du navigateur peut suffire. */ }
                        const candidate = api.selectFallback(null, cached, file);
                        if (candidate) {
                            saved = candidate;
                            source = candidate === cached ? "Copie du navigateur" : "Fichier local";
                        } else if (file) {
                            saved = file;
                            source = "Fichier local";
                        } else {
                            saved = { version: formatVersion, plan: api.planFile, revision: "initial", references: [], pixelsPerMeter: null };
                            source = "Aucune source valide";
                            sourceDetail = "Les anciennes calibrations sans empreinte ne sont pas utilisées. Une nouvelle calibration est possible.";
                        }
                    }
                }
                loadFailed = false;
                loadError = "";
                return saved;
            })().catch(function(error) {
                loadFailed = true;
                loadError = error.message || "Chargement du plan impossible.";
                throw error;
            }).finally(function() {
                loading = null;
                if (typeof root.dispatchEvent === "function" && typeof root.Event === "function") {
                    root.dispatchEvent(new root.Event("nomenclature-plan-metric-changed"));
                }
            });
            return loading;
        }
        // Référence métrique commune, indépendante des réglages des plantes.
        root.NomenclaturePlanMetric = {
            get metersPerPixel() { return saved && !loadFailed && saved.references.length === 3 ? 1 / saved.pixelsPerMeter : null; },
            get pixelsPerMeter() { return saved && !loadFailed ? saved.pixelsPerMeter : null; },
            get calibratedAt() { return saved && !loadFailed ? saved.calibratedAt : null; },
            get modifiedAt() { return saved && !loadFailed ? saved.modifiedAt || null : null; },
            get revisionNumber() { return saved && !loadFailed ? saved.revisionNumber || null : null; },
            get calibrationReport() { return saved && !loadFailed && saved.calibrationReport ? clone(saved.calibrationReport) : null; },
            get references() { return saved && !loadFailed ? JSON.parse(JSON.stringify(saved.references)) : []; },
            distanceMeters: function(a, b) {
                const ratio = this.metersPerPixel;
                return ratio === null ? null : Math.hypot(b.x - a.x, b.y - a.y) * ratio;
            }
        };
        function draw() {
            overlay.replaceChildren();
            const showingSaved = !editingSession && saved && !loadFailed && saved.references.length === 3;
            const visibleReferences = showingSaved ? saved.references : draft;
            const editable = !showingSaved || JSON.stringify(draft) === JSON.stringify(saved.references);
            if (!editorOpen || (!visibleReferences.length && !points.length)) { overlay.style.display = "none"; return; }
            overlay.style.display = "block";
            overlay.setAttribute("width", plan.naturalWidth);
            overlay.setAttribute("height", plan.naturalHeight);
            function shape(tag, attrs) {
                const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
                Object.keys(attrs).forEach(function(key) { el.setAttribute(key, attrs[key]); });
                overlay.append(el);
                return el;
            }
            const mapScale = Math.max(scale, 0.01);
            function segment(a, b, color) {
                if (a && b) shape("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y,
                    stroke: color, "stroke-width": 2, "vector-effect": "non-scaling-stroke" });
            }
            function handle(p, key, color, enabled) {
                if (!p) return;
                shape("circle", { cx: p.x, cy: p.y, r: 6 / mapScale, fill: "#fff",
                    stroke: color, "stroke-width": 2, "vector-effect": "non-scaling-stroke" });
                if (enabled) shape("circle", { cx: p.x, cy: p.y, r: 18 / mapScale,
                    fill: "transparent", "data-calibration-point": key, "class": "plan-calibration-handle" });
            }
            visibleReferences.forEach(function(ref, index) {
                if (points.length && index === editingIndex) return;
                segment(ref.a, ref.b, "#1769aa");
                const label = shape("text", { x: (ref.a.x + ref.b.x) / 2, y: (ref.a.y + ref.b.y) / 2,
                    "font-size": 14 / mapScale, fill: "#1769aa", stroke: "white", "stroke-width": 3,
                    "vector-effect": "non-scaling-stroke", "paint-order": "stroke" });
                label.textContent = String(index + 1);
                handle(ref.a, "draft:" + index + ":a", "#1769aa", editable && !picking && !points.length);
                handle(ref.b, "draft:" + index + ":b", "#1769aa", editable && !picking && !points.length);
            });
            if (picking || points.length) {
                segment(points[0], points[1], "#d35400");
                points.forEach(function(p, index) { handle(p, "working:" + index, "#d35400", picking); });
            }
        }
        function renderSaved() {
            const defined = saved && !loadFailed && saved.references.length === 3;
            $("planCalibrationSaved").textContent = loadFailed ? "Configuration indisponible." :
                defined ? "Échelle définie · " + number(saved.pixelsPerMeter) + " px/m" : "Échelle non définie.";
            const list = $("planCalibrationSavedList");
            list.replaceChildren();
            if (saved && !loadFailed) saved.references.forEach(function(ref) {
                const li = document.createElement("li");
                const ratio = ref.pixels / ref.meters;
                li.textContent = number(ref.pixels) + " px · " + number(ref.meters) + " m · " + number(ratio) + " px/m";
                list.append(li);
            });
        }
        function render(message) {
            renderSaved();
            const showingSaved = !editingSession && !loadFailed && saved && saved.references.length === 3;
            const visibleReferences = showingSaved ? saved.references : draft;
            dialog.classList.toggle("plan-calibration-review", !!showingSaved);
            dialog.classList.toggle("plan-calibration-edit", editingSession);
            const result = api.evaluate(visibleReferences);
            $("planCalibrationSummary").textContent = result.count ?
                (editingSession ? (draft.length === 3 ? "Échelle calculée · " : "Échelle provisoire · ") :
                "Échelle retenue · ") + number(result.pixelsPerMeter) + " px/m · " +
                number(result.metersPerPixel) + " m/px · " + result.count + " référence(s) utilisée(s) sur " + draft.length :
                (editingSession ? "Échelle à définir." : "Aucune échelle définie.");
            status.textContent = message || (draftConflict ? "Conflit de révision. Le brouillon et sa révision de départ sont conservés." : editingSession ? "" : draft.length !== 3 ?
                "Il faut exactement trois références pour enregistrer. Liste actuelle : " + draft.length + "." :
                "Les références signalées comme atypiques sont exclues de la moyenne.");
            const list = $("planCalibrationList");
            list.replaceChildren();
            result.rows.forEach(function(row, index) {
                const li = document.createElement("li");
                const text = document.createElement("span");
                text.textContent = (editingSession ? "Référence " + (index + 1) + " · Définie · " : "") +
                    number(row.pixels) + " px · " + number(row.ref.meters) + " m · " +
                    number(1 / row.ratio) + " px/m" + (row.excluded ? " · Atypique, exclue de la moyenne" : "");
                const remove = document.createElement("button");
                remove.type = "button";
                remove.textContent = "Supprimer";
                remove.addEventListener("click", function() { draft.splice(index, 1); render(); });
                const edit = document.createElement("button");
                edit.type = "button";
                edit.textContent = "Modifier";
                edit.addEventListener("click", function() { startPositioning(index); });
                if (showingSaved || reviewingSaved) li.append(text);
                else li.append(text, edit, remove);
                list.append(li);
            });
            if (editingSession) {
                for (let index = result.rows.length; index < 3; index++) {
                    const li = document.createElement("li");
                    const text = document.createElement("span");
                    text.textContent = "Référence " + (index + 1) + " · À définir";
                    li.append(text);
                    if (index === draft.length) {
                        const define = document.createElement("button");
                        define.type = "button";
                        define.textContent = "Définir";
                        define.addEventListener("click", function() { startPositioning(-1); });
                        li.append(define);
                    }
                    list.append(li);
                }
            }
            $("planCalibrationAdd").disabled = draft.length >= 3;
            $("planCalibrationSave").disabled = draft.length !== 3 || !result.count || saveBusy || loadFailed;
            const complete = draft.length === 3 && draft.every(function(ref) {
                return api.validReference(ref, plan.naturalWidth, plan.naturalHeight);
            });
            $("planCalibrationRemoteSave").disabled = !remoteWritesEnabled || saveBusy || (editingSession && !complete);
            $("planCalibrationRemoteSave").textContent = editingSession ? "Sauvegarder" : "Enregistrer";
            $("planCalibrationRemoteHint").textContent = editingSession && !complete ? "" : remoteSaveProblem() || "";
            $("planCalibrationCheckRevision").hidden = !draftInitialized || (draftBaseRevision !== null && !draftConflict);
            $("planCalibrationCheckRevision").disabled = saveBusy;
            $("planCalibrationRetry").hidden = !loadFailed;
            $("planCalibrationRetry").disabled = saveBusy;
        }
        function remoteSaveProblem() {
            if (!remoteWritesEnabled) return "Enregistrement partagé désactivé.";
            if (!isAdmin()) return "Mode administrateur requis.";
            if (saveBusy) return "Enregistrement en cours.";
            if (loadFailed) return loadError || "Chargement du plan impossible.";
            if (!identity) return "Vérification du plan en cours.";
            if (draft.length !== 3 || !draft.every(function(ref) {
                return api.validReference(ref, plan.naturalWidth, plan.naturalHeight);
            })) return "Trois références complètes sont nécessaires.";
            if (draftBaseRevision === null) {
                return "Révision de départ inconnue. Vérifiez la révision partagée avant d’enregistrer.";
            }
            if (draftConflict) return "Conflit de révision. Vérifiez la révision partagée avant de réessayer.";
            return null;
        }
        function remoteFeedback(state, message) {
            const feedback = $("planCalibrationRemoteFeedback");
            feedback.setAttribute("data-state", state);
            feedback.textContent = message;
            $("planCalibrationRemoteSave").textContent = state === "pending" ?
                "Sauvegarde en cours…" : editingSession ? "Sauvegarder" : "Enregistrer";
            if (typeof feedback.scrollIntoView === "function") feedback.scrollIntoView({ block: "nearest" });
        }
        function openDialog() {
            if (!isAdmin()) return;
            editorOpen = true;
            if (!dialog.open) dialog.show();
            draw();
        }
        function initializeDraft() {
            draft = saved && !loadFailed ? clone(saved.references) : [];
            reviewingSaved = draft.length === 3;
            draftBaseRevision = api.baseForDraft(sharedSnapshot, saved);
            draftInitialized = true;
            draftConflict = false;
        }
        function resetCommittedDraft() {
            if (!draftCommitted) return;
            draft = [];
            draftInitialized = false;
            draftBaseRevision = null;
            draftConflict = false;
            reviewingSaved = false;
            editingSession = false;
            draftCommitted = false;
            $("planCalibrationRemoteFeedback").textContent = "";
            $("planCalibrationRemoteFeedback").setAttribute("data-state", "");
        }
        function endPicking() {
            picking = false;
            pointer = null;
            editingIndex = -1;
            points = [];
            pendingMeters = "";
            picker.hidden = true;
            measure.hidden = true;
            draw();
        }
        function closeEditor() {
            editorRequest++;
            editorOpen = false;
            editingSession = false;
            endPicking();
            drag = null;
            dragTouchActive = false;
            if (dialog.open) dialog.close();
            resetCommittedDraft();
        }
        function updatePicker() {
            picker.querySelector("span").textContent = points.length === 0 ? "Sélectionnez le premier point." :
                points.length === 1 ? "Sélectionnez le deuxième point. Vous pouvez déplacer le premier." :
                "Ajustez les points orange, puis confirmez leurs positions.";
            $("planCalibrationConfirmPoints").disabled = points.length !== 2;
        }
        function startPositioning(index) {
            if (!isAdmin() || (index < 0 && draft.length >= 3)) return;
            endPicking();
            editorOpen = true;
            picking = true;
            editingIndex = index;
            if (index >= 0) {
                points = [{ x: draft[index].a.x, y: draft[index].a.y }, { x: draft[index].b.x, y: draft[index].b.y }];
                pendingMeters = String(draft[index].meters);
            }
            picker.hidden = false;
            if (dialog.open) dialog.close();
            updatePicker();
            draw();
        }
        entry.addEventListener("click", async function() {
            if (!isAdmin()) return;
            editingSession = false;
            if (typeof setProposalMenuOpen === "function") setProposalMenuOpen(false);
            const request = ++editorRequest;
            // Afficher immédiatement la dernière calibration disponible pendant l’actualisation.
            if (saved && !loadFailed) {
                if (!draftInitialized) initializeDraft();
                endPicking();
                render();
                openDialog();
            }
            try {
                await loadConfig();
                if (!isAdmin() || request !== editorRequest) return;
                if (!draftInitialized || (!editingSession && reviewingSaved)) initializeDraft();
                endPicking();
                measure.hidden = true;
                render();
                openDialog();
            } catch (error) {
                if (request !== editorRequest) return;
                if (!draftInitialized) { draft = []; draftBaseRevision = null; }
                render(error.message);
                openDialog();
                $("planCalibrationSave").disabled = true;
            }
        });
        $("planCalibrationAdd").addEventListener("click", function() { startPositioning(-1); });
        $("planCalibrationConfirmPoints").addEventListener("click", function() {
            if (!isAdmin() || points.length !== 2 || drag) return;
            const pixels = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
            if (pixels < 0.001) return;
            picking = false;
            picker.hidden = true;
            $("planCalibrationDistance").textContent = "Distance native · " + number(pixels) + " px";
            meters.value = pendingMeters;
            measure.hidden = false;
            openDialog();
            meters.focus();
        });
        $("planCalibrationCancelPoints").addEventListener("click", function() {
            endPicking();
            render();
            openDialog();
        });
        function moveDraggedPoint(event) {
            if (!drag || drag.id !== event.pointerId) return;
            const p = mapPointFromClient(event.clientX, event.clientY);
            p.x += drag.offsetX;
            p.y += drag.offsetY;
            p.x = Math.max(0, Math.min(plan.naturalWidth, p.x));
            p.y = Math.max(0, Math.min(plan.naturalHeight, p.y));
            const parts = drag.key.split(":");
            const other = parts[0] === "working" ? points[1 - Number(parts[1])] :
                draft[Number(parts[1])] && draft[Number(parts[1])][parts[2] === "a" ? "b" : "a"];
            if (other && Math.hypot(p.x - other.x, p.y - other.y) < 0.001) return;
            if (parts[0] === "working") points[Number(parts[1])] = p;
            else if (draft[Number(parts[1])]) draft[Number(parts[1])][parts[2]] = p;
            draw();
        }
        container.addEventListener("pointerdown", function(event) {
            if (!editorOpen || !isAdmin() || !event.isPrimary || event.button !== 0) return;
            const handle = event.target.closest("[data-calibration-point]");
            if (handle) {
                if (reviewingSaved) { reviewingSaved = false; draftCommitted = false; render(); }
                event.preventDefault();
                event.stopImmediatePropagation();
                pointer = null;
                const key = handle.getAttribute("data-calibration-point");
                const parts = key.split(":");
                const point = parts[0] === "working" ? points[Number(parts[1])] : draft[Number(parts[1])][parts[2]];
                const pointerPoint = mapPointFromClient(event.clientX, event.clientY);
                drag = { id: event.pointerId, key: key, offsetX: point.x - pointerPoint.x, offsetY: point.y - pointerPoint.y };
                dragTouchActive = event.pointerType === "touch";
                container.setPointerCapture(event.pointerId);
                return;
            }
            if (!picking || points.length >= 2 || event.target.closest("#mapCompass")) return;
            ignoreClickUntil = 0;
            pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
        }, true);
        window.addEventListener("pointermove", function(event) {
            if (drag && drag.id === event.pointerId) {
                event.preventDefault();
                moveDraggedPoint(event);
                return;
            }
            if (pointer && pointer.id === event.pointerId &&
                Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) pointer.moved = true;
        }, true);
        ["touchstart", "touchmove", "touchend", "touchcancel"].forEach(function(type) {
            document.addEventListener(type, function(event) {
                if (!dragTouchActive) return;
                if (event.cancelable) event.preventDefault();
                event.stopImmediatePropagation();
                if (type === "touchend" || type === "touchcancel") dragTouchActive = false;
            }, { capture: true, passive: false });
        });
        window.addEventListener("pointercancel", function(event) {
            if (drag && drag.id === event.pointerId) { drag = null; render(); draw(); }
            pointer = null;
        }, true);
        window.addEventListener("pointerup", function(event) {
            if (drag && drag.id === event.pointerId) {
                moveDraggedPoint(event);
                drag = null;
                ignoreClickUntil = Date.now() + 500;
                render();
                draw();
                return;
            }
            if (!picking || !pointer || pointer.id !== event.pointerId) return;
            const candidate = pointer;
            pointer = null;
            if (candidate.moved || Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > 8) return;
            const rect = container.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
            const point = mapPointFromClient(event.clientX, event.clientY);
            if (point.x < 0 || point.y < 0 || point.x > plan.naturalWidth || point.y > plan.naturalHeight) return;
            if (points.length && Math.hypot(point.x - points[0].x, point.y - points[0].y) < 0.001) return;
            points.push(point);
            ignoreClickUntil = Date.now() + 500;
            updatePicker();
            draw();
        }, true);
        container.addEventListener("click", function(event) {
            if (Date.now() < ignoreClickUntil) {
                event.preventDefault();
                event.stopImmediatePropagation();
                ignoreClickUntil = 0;
            }
        }, true);
        measure.addEventListener("submit", function(event) {
            event.preventDefault();
            if (!isAdmin() || points.length !== 2) return;
            const ref = { a: points[0], b: points[1], meters: Number(meters.value),
                pixels: Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) };
            if (!api.validReference(ref, plan.naturalWidth, plan.naturalHeight)) {
                render("Saisissez une distance strictement positive.");
                return;
            }
            if (editingIndex >= 0) draft[editingIndex] = ref;
            else if (draft.length < 3) draft.push(ref);
            endPicking();
            measure.hidden = true;
            render();
        });
        $("planCalibrationClear").addEventListener("click", function() {
            draft = [];
            endPicking();
            measure.hidden = true;
            render("La liste de travail est vide. Le fichier partagé reste inchangé.");
        });
        $("planCalibrationNewDraft").addEventListener("click", async function() {
            if (!isAdmin() || saveBusy) return;
            const request = editorRequest;
            try {
                await loadConfig();
                if (!isAdmin() || loadFailed || request !== editorRequest || !editorOpen) return;
                initializeDraft();
                reviewingSaved = false;
                editingSession = true;
                draftCommitted = false;
                draft = [];
                $("planCalibrationRemoteFeedback").textContent = "";
                $("planCalibrationRemoteFeedback").setAttribute("data-state", "");
                endPicking();
                render();
            } catch (error) { render(error.message || "Chargement impossible. Brouillon conservé."); }
        });
        $("planCalibrationClose").addEventListener("click", closeEditor);
        $("planCalibrationCloseTop").addEventListener("click", closeEditor);
        dialog.addEventListener("close", function() {
            // Le dialogue se ferme aussi temporairement pendant le placement des points.
            if (!dialog.open && !picking && editorOpen) {
                editorRequest++;
                editorOpen = false;
                editingSession = false;
                resetCommittedDraft();
            }
        });
        dialog.addEventListener("cancel", function(event) { event.preventDefault(); closeEditor(); });
        window.addEventListener("nomenclature-map-view-changed", draw);
        function configFromDraft() {
            if (!identity) throw new Error("Empreinte du plan indisponible.");
            const now = new Date().toISOString();
            return api.createCalibration(draft, plan.naturalWidth, plan.naturalHeight, revision(), now, {
                planSha256: identity.sha256, revisionNumber: api.nextRevision(saved && saved.revisionNumber || "0"), modifiedAt: now
            });
        }
        // Adaptateur de fichier local, indépendant du stockage partagé.
        async function saveLocalConfig(config) {
            const handles = await window.showOpenFilePicker({ multiple: false,
                types: [{ description: "Configuration JSON", accept: { "application/json": [".json"] } }] });
            const baseline = await readConfig();
            const handle = handles[0];
            if (!handle || handle.name !== "plan-scale.json") throw new Error("Sélectionnez le fichier plan-scale.json du projet local.");
            const file = await handle.getFile();
            const current = validateConfig(JSON.parse(await file.text()));
            if (current.revision !== baseline.revision) throw new Error("Le fichier local a changé. Réessayez avant de l’écraser.");
            if (!isAdmin()) throw new Error("Édition interrompue.");
            const writable = await handle.createWritable();
            await writable.write(JSON.stringify(config, null, 2) + "\n");
            await writable.close();
            const served = await readConfig();
            if (served.revision !== config.revision) throw new Error("Fichier écrit, mais le serveur ne sert pas ce fichier. Vérifiez le dossier sélectionné.");
            return served;
        }
        function exportFile(config) {
            const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2) + "\n"], { type: "application/json" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "plan-scale.json";
            link.click();
            setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
        }
        $("planCalibrationRetry").addEventListener("click", async function() {
            if (saveBusy) return;
            saveBusy = true;
            remoteFeedback("checking", "Vérification du plan en cours…");
            try {
                await loadConfig();
                if (!draftInitialized) initializeDraft();
                remoteFeedback("success", "Plan vérifié. Le brouillon a été conservé.");
            } catch (error) {
                remoteFeedback("error", error.message || "Chargement du plan impossible.");
            } finally {
                saveBusy = false;
                render();
            }
        });
        $("planCalibrationCheckRevision").addEventListener("click", async function() {
            if (!isAdmin() || saveBusy || loadFailed || !identity) return;
            saveBusy = true;
            remoteFeedback("checking", "Vérification de la révision partagée…");
            render();
            try {
                const current = await readSharedConfig();
                const number = current ? current.revisionNumber : "0";
                const accepted = window.confirm("La révision partagée est " + number +
                    ". Utiliser cette révision comme nouvelle base de votre brouillon actuel ? Les mesures partagées pourront être remplacées.");
                if (!accepted) {
                    remoteFeedback("error", "Révision de départ inchangée. Brouillon conservé.");
                    return;
                }
                draftBaseRevision = number;
                draftConflict = false;
                sharedSnapshot = { number: number, revision: current ? current.revision : null };
                remoteFeedback("success", "Révision de départ " + number + " confirmée. Brouillon conservé.");
            } catch (error) {
                remoteFeedback("error", "Vérification impossible. " + (error.message || "Brouillon conservé."));
            } finally {
                saveBusy = false;
                render();
            }
        });
        $("planCalibrationRemoteSave").addEventListener("click", async function() {
            const problem = remoteSaveProblem();
            if (problem) { remoteFeedback("error", problem); return; }
            saveBusy = true;
            remoteFeedback("pending", "Enregistrement de la calibration en cours…");
            dialog.inert = true;
            try {
                const config = configFromDraft();
                const result = await saveSharedConfig(config, draftBaseRevision);
                if (result.status === "conflict") {
                    draftConflict = true;
                    remoteFeedback("error", "Conflit de révision (" + result.currentRevision + "). Brouillon et révision de départ conservés.");
                    return;
                }
                saved = result.calibration;
                source = "Supabase TEST";
                sourceDetail = "";
                loadFailed = false;
                sharedSnapshot = { number: saved.revisionNumber, revision: saved.revision };
                initializeDraft();
                editingSession = false;
                draftCommitted = true;
                writeCache(saved);
                if (typeof root.dispatchEvent === "function" && typeof root.Event === "function") {
                    root.dispatchEvent(new root.Event("nomenclature-plan-metric-changed"));
                }
                remoteFeedback("success", "Calibration partagée enregistrée et confirmée.");
            } catch (error) {
                remoteFeedback("error", "Enregistrement impossible. " + (error.message || "Calibration active et brouillon conservés."));
            } finally {
                saveBusy = false;
                dialog.inert = false;
                render();
            }
        });
        $("planCalibrationSave").addEventListener("click", async function() {
            if (!isAdmin() || saveBusy || !saved || loadFailed || draft.length !== 3 || !draft.every(function(ref) { return api.validReference(ref, plan.naturalWidth, plan.naturalHeight); })) return;
            if (typeof window.showOpenFilePicker !== "function") {
                exportFile(configFromDraft());
                status.textContent = "Export créé. Remplacez plan-scale.json dans le dossier servi pour partager cette échelle.";
                return;
            }
            const config = configFromDraft();
            saveBusy = true;
            dialog.inert = true;
            try {
                await saveLocalConfig(config);
                render("Fichier local enregistré. La calibration active reste inchangée.");
            } catch (error) {
                if (error.name !== "AbortError") render(error.message || "Enregistrement impossible.");
            } finally {
                saveBusy = false;
                dialog.inert = false;
                $("planCalibrationSave").disabled = !saved || loadFailed || draft.length !== 3 || !api.evaluate(draft).count;
            }
        });
        function syncAdmin() {
            const active = isAdmin();
            entry.hidden = !active;
            menu.classList.toggle("has-plan-calibration", active);
            if (!active) {
                endPicking();
                closeEditor();
                draft = [];
                draftInitialized = false;
                draftBaseRevision = null;
                draftConflict = false;
                editingSession = false;
                draftCommitted = false;
            }
        }
        new MutationObserver(syncAdmin).observe(adminControls, { attributes: true, attributeFilter: ["class"] });
        syncAdmin();
        loadConfig().catch(function(error) { console.warn("Échelle du plan :", error.message); });
    }
})(globalThis);
