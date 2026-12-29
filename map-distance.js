/* Maintien de deux doigts pour une mesure temporaire, sans interception des gestes. */
(function(root) {
    function createHoldMeasure(options) {
        const delay = Math.max(500, Math.min(1000, options.delay || 500));
        const tolerance = options.tolerance === undefined ? 6 : options.tolerance;
        const now = options.now || Date.now;
        const schedule = options.schedule || setTimeout;
        const unschedule = options.unschedule || clearTimeout;
        let state = "idle", timer = null, firstAt = null, initial = null, latest = null, shownAt = null;
        let displayedView = null;
        function snapshot(touches) {
            return Array.from(touches).sort(function(a, b) { return a.identifier - b.identifier; })
                .map(function(t) { return { id: t.identifier, x: t.clientX, y: t.clientY }; });
        }
        function changed(a, b, limit) {
            return !a || !b || a.length !== b.length || a.some(function(p, i) {
                return p.id !== b[i].id || Math.hypot(p.x - b[i].x, p.y - b[i].y) > limit;
            });
        }
        function stop(block) {
            if (timer !== null) unschedule(timer);
            timer = null;
            state = block ? "blocked" : "idle";
            initial = latest = shownAt = null;
            if (!block) firstAt = null;
        }
        function start(touches) {
            const pair = snapshot(touches);
            if (pair.length === 1 && state === "idle") { firstAt = now(); return; }
            if (pair.length !== 2 || state !== "idle" || firstAt === null || now() - firstAt > 220) {
                stop(true); return;
            }
            state = "waiting";
            initial = latest = pair;
            timer = schedule(function() {
                timer = null;
                if (state !== "waiting") return;
                if (options.show(initial) === false) { stop(true); return; }
                displayedView = options.viewKey();
                shownAt = latest;
                state = "shown";
            }, delay);
        }
        function move(touches) {
            const pair = snapshot(touches);
            if (state === "waiting" && changed(initial, pair, tolerance)) stop(true);
            else if (state === "waiting") latest = pair;
            else if (state === "shown" && changed(shownAt, pair, 0)) stop(true);
        }
        function end(touches) { stop(touches.length !== 0); }
        function dismiss() {
            if (displayedView === null) return;
            displayedView = null;
            options.hide();
        }
        function viewChanged() {
            if (displayedView !== null && displayedView !== options.viewKey()) {
                dismiss();
                if (state === "shown" || state === "waiting") stop(true);
            }
        }
        return { start: start, move: move, end: end, dismiss: dismiss, cancel: function() { stop(true); }, viewChanged: viewChanged };
    }
    function distanceMeters(a, b, pixelsPerMeter) {
        if (!Number.isFinite(pixelsPerMeter) || pixelsPerMeter <= 0) return null;
        const distance = Math.hypot(b.x - a.x, b.y - a.y) / pixelsPerMeter;
        return Number.isFinite(distance) ? distance : null;
    }
    const api = { createHoldMeasure: createHoldMeasure, distanceMeters: distanceMeters };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.NomenclatureMapDistance = api;
})(globalThis);
