/* Présentation PC : les grands écrans dotés d’un pointeur précis incluent les hybrides. */
(function() {
    const layout = window.matchMedia("(min-width: 960px) and (any-pointer: fine)");
    window.NomenclatureDesktopLayout = layout;
    document.addEventListener("DOMContentLoaded", function() {
        const home = document.getElementById("desktopHomeButton");
        const ranking = document.getElementById("desktopRankingButton");
        const share = document.getElementById("desktopShareButton");
        if (!home || !ranking || !share) return;
        home.addEventListener("click", function() { document.getElementById("mobileNavHome").click(); });
        ranking.addEventListener("click", function() { document.getElementById("mobileNavRanking").click(); });
        share.addEventListener("click", function() { document.getElementById("qrShareButton").click(); });
    });
})();
