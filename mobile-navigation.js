(function () {
    const nav = document.getElementById("mobileNavigation");
    const contribution = document.getElementById("proposalMenuContainer");
    const toggle = document.getElementById("addTerrainButton");
    const originalPlace = document.createComment("proposal menu position");
    contribution.before(originalPlace);
    const media = window.matchMedia("(max-width: 600px), (pointer: coarse)");
    // Native safe-area values are applied by CSS. Only use the calibrated
    // Android fallback when neither viewport reports a bottom inset.
    const safeAreaProbe = document.createElement("div");
    safeAreaProbe.style.cssText = "position:fixed;bottom:0;left:0;width:0;height:env(safe-area-inset-bottom, 0px);visibility:hidden;pointer-events:none";
    document.body.append(safeAreaProbe);
    const isAndroid = /Android/i.test(navigator.userAgent);
    function updateBottomInset() {
        const viewport = window.visualViewport;
        const focused = document.activeElement;
        const editing = focused && focused.matches("input, textarea, select, [contenteditable='true']");
        const visualInset = viewport && viewport.scale === 1 && !editing
            ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
            : 0;
        const nativeInset = safeAreaProbe.getBoundingClientRect().height;
        const fallback = isAndroid && !editing && (!viewport || viewport.scale === 1) &&
            nativeInset === 0 && visualInset === 0 ? 10 : 0;
        document.body.style.setProperty("--mobile-visual-inset", visualInset + "px");
        document.body.style.setProperty("--mobile-android-fallback", fallback + "px");
    }
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", updateBottomInset);
        window.visualViewport.addEventListener("scroll", updateBottomInset);
    }
    window.addEventListener("resize", updateBottomInset);
    window.addEventListener("orientationchange", updateBottomInset);
    document.addEventListener("focusin", updateBottomInset);
    document.addEventListener("focusout", function () { requestAnimationFrame(updateBottomInset); });
    updateBottomInset();
    const contributionIcon = document.createElement("span");
    contributionIcon.className = "mobile-nav-content";
    contributionIcon.innerHTML = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M24 56V38\"/><path d=\"M24 46C14 46 8 40 8 30C18 30 24 36 24 46Z\"/><path d=\"M24 38C24 27 31 20 41 20C41 31 34 38 24 38Z\"/><path d=\"M50 8V20M44 14H56\"/></svg>" + "<span>Contribuer</span>";
    toggle.append(contributionIcon);
    toggle.setAttribute("aria-label", "Contribuer");
    [
        ["addPlantMenuAction", "Ajouter une plante"],
        ["proposePlantNameModificationButton", "Modifier une plante"],
        ["deletePlantMenuAction", "Supprimer une plante"]
    ].forEach(function (item) {
        const label = document.createElement("span");
        label.className = "mobile-proposal-label";
        label.textContent = item[1];
        document.getElementById(item[0]).append(label);
    });
    function updateLayout() {
        if (media.matches && !window.NomenclatureDesktopLayout?.matches) {
            document.getElementById("mobileNavContribution").append(contribution);
            toggle.classList.add("mobile-nav-button");
            document.body.classList.add("mobile-nav-ready");
        } else {
            if (typeof setProposalMenuOpen === "function") setProposalMenuOpen(false);
            originalPlace.after(contribution);
            toggle.classList.remove("mobile-nav-button");
            document.body.classList.remove("mobile-nav-ready");
        }
    }
    function selectEntry(id) {
        nav.querySelectorAll(".mobile-nav-button").forEach(function (button) {
            if (button.id === id && id !== "mobileNavHome") button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        });
    }
    const ranking = document.getElementById("mobileRankingDialog");
    document.getElementById("mobileNavHome").addEventListener("click", function () {
        const plan = document.getElementById("plan");
        if (plan && plan.naturalWidth && plan.naturalHeight) resetView();
    });
    document.getElementById("mobileNavPlay").addEventListener("click", function () {
        setProposalMenuOpen(false);
        document.getElementById("gameModeButton").click();
    });
    document.getElementById("mobileNavRanking").addEventListener("click", function () {
        setProposalMenuOpen(false);
        selectEntry("mobileNavRanking");
        ranking.showModal();
    });
    document.getElementById("mobileRankingClose").addEventListener("click", function () { ranking.close(); });
    ranking.addEventListener("close", function () { selectEntry("mobileNavHome"); });
    toggle.addEventListener("click", function () { selectEntry("mobileNavHome"); });
    document.getElementById("mobileNavShare").addEventListener("click", function () {
        setProposalMenuOpen(false);
        selectEntry("mobileNavShare");
        document.getElementById("qrShareButton").click();
    });
    document.getElementById("qrOverlay").addEventListener("click", function () { selectEntry("mobileNavHome"); });
    media.addEventListener("change", updateLayout);
    window.NomenclatureDesktopLayout?.addEventListener("change", updateLayout);
    updateLayout();
})();
