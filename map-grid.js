/* Quadrillage métrique fixe dans le repère de l’écran. */
(function(root) {
    function gridLayout(active, pixelsPerMeter, zoom, center, detailZoomThreshold) {
        if (!active || !Number.isFinite(pixelsPerMeter) || pixelsPerMeter <= 0 ||
            !Number.isFinite(zoom) || !Number.isFinite(detailZoomThreshold) || zoom < detailZoomThreshold ||
            zoom <= 0 || !center ||
            !Number.isFinite(center.x) || !Number.isFinite(center.y)) return null;
        const spacing = pixelsPerMeter * zoom;
        if (!Number.isFinite(spacing) || spacing <= 0) return null;
        return { spacing: spacing, x: center.x, y: center.y };
    }
    const api = { gridLayout: gridLayout };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.NomenclaturePlanGrid = api;
})(globalThis);
