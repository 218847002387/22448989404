window.ZyrAuth = (function () {
    const COOKIE_LOGGED = "Esta_iniciado_sesion_worker";
    const COOKIE_UIDD = "Worker_UIDD";
    const COOKIE_NAME = "Worker_Nombre";

    function formatUIDD(raw) {
        const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
        const parts = clean.match(/.{1,4}/g);
        return parts ? parts.join("-") : "";
    }

    function isValidUIDD(uidd) {
        return /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(uidd || "").trim().toUpperCase());
    }

    async function sha256Hex(text) {
        if (!window.crypto || !window.crypto.subtle) {
            throw new Error("SHA-256 requiere HTTPS o localhost (GitHub Pages / Live Server).");
        }
        const enc = new TextEncoder().encode(String(text));
        const buf = await window.crypto.subtle.digest("SHA-256", enc);
        return Array.from(new Uint8Array(buf))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
    }

    async function verifyPassword(inputPassword, account) {
        if (!account) return false;
        if (account.password_sha256) {
            const hash = await sha256Hex(inputPassword);
            return hash.toLowerCase() === String(account.password_sha256).trim().toLowerCase();
        }
        if (typeof account.password === "string") {
            return inputPassword === account.password;
        }
        return false;
    }

    function setCookie(name, value, persistDays) {
        const secure = window.location.protocol === "https:" ? "; Secure" : "";
        const age = persistDays ? `; max-age=${persistDays * 86400}` : "";
        document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; SameSite=Lax${age}${secure}`;
    }

    function getCookie(name) {
        const target = `${encodeURIComponent(name)}=`;
        const parts = document.cookie.split(";");
        for (const p of parts) {
            const trimmed = p.trim();
            if (trimmed.startsWith(target)) {
                return decodeURIComponent(trimmed.slice(target.length));
            }
        }
        return "";
    }

    function saveSession(uidd, displayName, remember) {
        const days = remember ? 7 : 0;
        setCookie(COOKIE_LOGGED, "true", days);
        setCookie(COOKIE_UIDD, uidd, days);
        setCookie(COOKIE_NAME, displayName || uidd, days);
    }

    function clearSession() {
        const secure = window.location.protocol === "https:" ? "; Secure" : "";
        [COOKIE_LOGGED, COOKIE_UIDD, COOKIE_NAME].forEach((name) => {
            document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax${secure}`;
        });
    }

    function getSession() {
        return {
            loggedIn: getCookie(COOKIE_LOGGED) === "true",
            uidd: formatUIDD(getCookie(COOKIE_UIDD)),
            name: getCookie(COOKIE_NAME)
        };
    }

    async function fetchJsonNoCache(path) {
        const sep = path.includes("?") ? "&" : "?";
        const res = await fetch(`${path}${sep}t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${path}`);
        return res.json();
    }

    function showToast(type, title, message) {
        let stack = document.getElementById("toast-stack");
        if (!stack) {
            stack = document.createElement("div");
            stack.id = "toast-stack";
            stack.className = "toast-stack";
            document.body.appendChild(stack);
        }

        const icons = {
            error: "fas fa-exclamation-circle",
            success: "fas fa-check-circle",
            info: "fas fa-info-circle",
            warning: "fas fa-exclamation-triangle"
        };

        const el = document.createElement("div");
        el.className = `toast-banner ${type || "error"}`;
        el.innerHTML = `
            <i class="${icons[type] || icons.error}"></i>
            <div class="toast-content">
                <strong>${String(title || "Aviso").replace(/</g, "&lt;")}</strong>
                <span>${String(message || "").replace(/</g, "&lt;")}</span>
            </div>
            <div class="toast-progress"></div>
        `;
        stack.appendChild(el);

        setTimeout(() => {
            el.style.transition = "opacity 0.25s ease, transform 0.25s ease";
            el.style.opacity = "0";
            el.style.transform = "translateX(24px)";
            setTimeout(() => el.remove(), 260);
        }, 5000);
    }

    function initParticles(canvasId) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const ctx = canvas.getContext("2d");
        let w = (canvas.width = window.innerWidth);
        let h = (canvas.height = window.innerHeight);
        const mouse = { x: -9999, y: -9999 };

        window.addEventListener("resize", () => {
            w = canvas.width = window.innerWidth;
            h = canvas.height = window.innerHeight;
        }, { passive: true });
        window.addEventListener("mousemove", (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        }, { passive: true });

        const count = Math.min(38, Math.floor(w / 32));
        const pts = Array.from({ length: count }, () => ({
            x: Math.random() * w,
            y: Math.random() * h,
            r: Math.random() * 2 + 0.7,
            vx: (Math.random() - 0.5) * 0.28,
            vy: -(Math.random() * 0.36 + 0.14),
            a: Math.random() * 0.45 + 0.18
        }));

        (function loop() {
            ctx.clearRect(0, 0, w, h);
            for (const p of pts) {
                const dx = p.x - mouse.x;
                const dy = p.y - mouse.y;
                const d = Math.hypot(dx, dy);
                if (d < 100 && d > 0) {
                    const f = (100 - d) / 100;
                    p.x += (dx / d) * f * 1.2;
                    p.y += (dy / d) * f * 1.2;
                }
                p.x += p.vx;
                p.y += p.vy;
                if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
                if (p.x < -10) p.x = w + 10;
                if (p.x > w + 10) p.x = -10;

                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(230, 21, 41, ${p.a})`;
                ctx.shadowBlur = 9;
                ctx.shadowColor = "rgba(204, 18, 36, 0.72)";
                ctx.fill();
            }
            requestAnimationFrame(loop);
        })();
    }

    function bindSpotlights() {
        if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
        document.addEventListener("mousemove", (e) => {
            const el = e.target.closest(".spotlight-surface");
            if (!el) return;
            const r = el.getBoundingClientRect();
            el.style.setProperty("--mouse-x", `${e.clientX - r.left}px`);
            el.style.setProperty("--mouse-y", `${e.clientY - r.top}px`);
        });
    }

    return {
        formatUIDD,
        isValidUIDD,
        sha256Hex,
        verifyPassword,
        saveSession,
        clearSession,
        getSession,
        fetchJsonNoCache,
        showToast,
        initParticles,
        bindSpotlights
    };
})();
