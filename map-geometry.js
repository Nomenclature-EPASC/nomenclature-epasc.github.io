/* Transformations du plan, en coordonnées locales de la zone cartographique. */
(function (root) {
    function rotate(point, angle) {
        const c = Math.cos(angle), s = Math.sin(angle);
        return { x: c * point.x - s * point.y, y: s * point.x + c * point.y };
    }
    function project(point, view) {
        const p = rotate({ x: point.x * view.scale, y: point.y * view.scale }, view.rotation);
        return { x: view.x + p.x, y: view.y + p.y };
    }
    function unproject(point, view) {
        const p = rotate({ x: point.x - view.x, y: point.y - view.y }, -view.rotation);
        return { x: p.x / view.scale, y: p.y / view.scale };
    }
    function anchoredView(world, screen, scale, rotation) {
        const p = rotate({ x: world.x * scale, y: world.y * scale }, rotation);
        return { x: screen.x - p.x, y: screen.y - p.y, scale: scale, rotation: rotation };
    }
    function angleDelta(next, previous) {
        return Math.atan2(Math.sin(next - previous), Math.cos(next - previous));
    }
    function touchPair(touches, rect) {
        const pair = Array.from(touches).sort(function(a, b) { return a.identifier - b.identifier; });
        const a = pair[0], b = pair[1];
        const dx = b.clientX - a.clientX, dy = b.clientY - a.clientY;
        return { center: { x: (a.clientX + b.clientX) / 2 - rect.left,
            y: (a.clientY + b.clientY) / 2 - rect.top },
            distance: Math.hypot(dx, dy) };
    }
    // Longueur en pixels CSS d'une distance ronde en mètres.
    function scaleBar(pixelsPerMeter, zoom, maxWidth) {
        const pixelsPerRealMeter = pixelsPerMeter * zoom;
        if (!(pixelsPerMeter > 0) || !(zoom > 0) || !(maxWidth > 0) ||
            !Number.isFinite(pixelsPerRealMeter) || !Number.isFinite(maxWidth)) return null;
        const limit = maxWidth / pixelsPerRealMeter;
        if (!(limit > 0) || !Number.isFinite(limit)) return null;
        const magnitude = Math.pow(10, Math.floor(Math.log10(limit)));
        const distance = (limit / magnitude >= 5 ? 5 : limit / magnitude >= 2 ? 2 : 1) * magnitude;
        const width = distance * pixelsPerRealMeter;
        return distance > 0 && Number.isFinite(width) ? { meters: distance, width: width } : null;
    }
    const geometry = { rotate: rotate, project: project, unproject: unproject, scaleBar: scaleBar,
        anchoredView: anchoredView, angleDelta: angleDelta, touchPair: touchPair };
    if (typeof module !== "undefined" && module.exports) module.exports = geometry;
    else root.NomenclatureMapGeometry = geometry;
})(globalThis);
