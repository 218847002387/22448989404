window.ZyrMarkdown = (function () {
    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function safeUrl(rawUrl) {
        const trimmed = String(rawUrl ?? "").trim();
        if (/^https?:\/\//i.test(trimmed) || /^\/[^/]/.test(trimmed) || /^\.\//.test(trimmed)) {
            return trimmed;
        }
        return "";
    }

    function formatDiscordTimestamp(unixSec, style) {
        const date = new Date(Number(unixSec) * 1000);
        if (Number.isNaN(date.getTime())) return String(unixSec);

        const locale = "es-CR";
        switch (style) {
            case "t":
                return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
            case "T":
                return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
            case "d":
                return date.toLocaleDateString(locale);
            case "D":
                return date.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
            case "F":
                return date.toLocaleString(locale, {
                    weekday: "long", day: "numeric", month: "long", year: "numeric",
                    hour: "2-digit", minute: "2-digit"
                });
            case "R": {
                const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
                const abs = Math.abs(diffSec);
                const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
                if (abs < 60) return rtf.format(diffSec, "second");
                if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
                if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
                if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), "day");
                if (abs < 31536000) return rtf.format(Math.round(diffSec / 2592000), "month");
                return rtf.format(Math.round(diffSec / 31536000), "year");
            }
            case "f":
            default:
                return date.toLocaleString(locale, {
                    day: "numeric", month: "long", year: "numeric",
                    hour: "2-digit", minute: "2-digit"
                });
        }
    }

    function render(input) {
        if (!input) return "";
        const placeholders = [];
        const hold = (html) => {
            const key = `\u0000ZYRPH_${placeholders.length}\u0000`;
            placeholders.push(html);
            return key;
        };

        let src = String(input).replace(/\r\n/g, "\n");

        src = src.replace(/\x60\x60\x60([a-zA-Z0-9_+-]*)\n?([\s\S]*?)\x60\x60\x60/g, (_, lang, code) => {
            const safeLang = escapeHtml(lang || "texto");
            const safeCode = escapeHtml(code.replace(/\n$/, ""));
            return hold(
                `<div class="dc-code-block">
                    <div class="dc-code-head">
                        <span>${safeLang}</span>
                        <button type="button" class="dc-code-copy">Copiar</button>
                    </div>
                    <pre><code>${safeCode}</code></pre>
                </div>`
            );
        });

        src = src.replace(/\x60([^\x60\n]+)\x60/g, (_, code) => {
            return hold(`<code class="dc-inline-code">${escapeHtml(code)}</code>`);
        });

        src = src.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
            const valid = safeUrl(url);
            if (!valid) return escapeHtml(alt);
            const eAlt = escapeHtml(alt || "Imagen adjunta");
            const eUrl = escapeHtml(valid);
            return hold(
                `<img src="${eUrl}" alt="${eAlt}" class="dc-inline-img" loading="lazy" data-lightbox-url="${eUrl}" data-lightbox-title="${eAlt}">`
            );
        });

        src = src.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
            const valid = safeUrl(url);
            if (!valid) return escapeHtml(label);
            return hold(
                `<a href="${escapeHtml(valid)}" target="_blank" rel="noopener noreferrer">${formatInline(escapeHtml(label))}</a>`
            );
        });

        src = escapeHtml(src);

        src = src.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
            const clean = url.replace(/[.,;:!?)]+$/, "");
            const suffix = url.slice(clean.length);
            return hold(`<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>`) + suffix;
        });

        const lines = src.split("\n");
        const out = [];
        let i = 0;

        while (i < lines.length) {
            const line = lines[i];

            if (/^\u0000ZYRPH_\d+\u0000$/.test(line.trim())) {
                out.push(line.trim());
                i++;
                continue;
            }

            if (line.startsWith("&gt;&gt;&gt; ")) {
                const rest = [line.slice(13), ...lines.slice(i + 1)];
                out.push(`<blockquote class="dc-blockquote">${rest.map((l) => formatInline(l)).join("<br>")}</blockquote>`);
                break;
            }

            if (line.startsWith("&gt; ")) {
                const quoteLines = [];
                while (i < lines.length && lines[i].startsWith("&gt; ")) {
                    quoteLines.push(formatInline(lines[i].slice(5)));
                    i++;
                }
                out.push(`<blockquote class="dc-blockquote">${quoteLines.join("<br>")}</blockquote>`);
                continue;
            }

            // Línea horizontal
            if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
                out.push("<hr>");
                i++;
                continue;
            }

            // Encabezados (#, ##, ###) y subtexto (-#)
            const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
            if (headingMatch) {
                const lvl = headingMatch[1].length;
                out.push(`<h${lvl}>${formatInline(headingMatch[2])}</h${lvl}>`);
                i++;
                continue;
            }
            if (line.startsWith("-# ")) {
                out.push(`<span class="dc-subtext">${formatInline(line.slice(3))}</span>`);
                i++;
                continue;
            }

            // Checklist (- [ ] / - [x])
            if (/^[-*]\s+\[( |x|X)\]\s+/.test(line)) {
                const items = [];
                while (i < lines.length && /^[-*]\s+\[( |x|X)\]\s+/.test(lines[i])) {
                    const m = lines[i].match(/^[-*]\s+\[( |x|X)\]\s+(.+)$/);
                    const done = m[1].toLowerCase() === "x";
                    items.push(
                        `<li class="dc-check-item ${done ? "checked" : ""}">
                            <span class="dc-check-box" aria-hidden="true">${done ? "✓" : ""}</span>
                            <span class="dc-check-text">${formatInline(m[2])}</span>
                        </li>`
                    );
                    i++;
                }
                out.push(`<ul class="dc-checklist">${items.join("")}</ul>`);
                continue;
            }

            // Lista no ordenada
            if (/^[-*]\s+/.test(line)) {
                const items = [];
                while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
                    items.push(`<li>${formatInline(lines[i].replace(/^[-*]\s+/, ""))}</li>`);
                    i++;
                }
                out.push(`<ul class="dc-list">${items.join("")}</ul>`);
                continue;
            }

            // Lista numerada
            if (/^\d+\.\s+/.test(line)) {
                const items = [];
                while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
                    items.push(`<li>${formatInline(lines[i].replace(/^\d+\.\s+/, ""))}</li>`);
                    i++;
                }
                out.push(`<ol class="dc-list">${items.join("")}</ol>`);
                continue;
            }

            // Línea vacía
            if (line.trim() === "") {
                i++;
                continue;
            }

            // Párrafo normal (unir líneas consecutivas de texto con <br>)
            const pLines = [];
            while (
                i < lines.length &&
                lines[i].trim() !== "" &&
                !/^(#{1,3}\s|-#\s|&gt;\s|&gt;&gt;&gt;\s|[-*]\s|\d+\.\s|(-{3,}|\*{3,})$|\u0000ZYRPH_\d+\u0000$)/.test(lines[i])
            ) {
                pLines.push(formatInline(lines[i]));
                i++;
            }
            out.push(`<p>${pLines.join("<br>")}</p>`);
        }

        let html = out.join("\n");
        for (let pass = 0; pass < 2; pass++) {
            html = html.replace(/\u0000ZYRPH_(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] ?? "");
        }
        return html;
    }

    function formatInline(text) {
        let s = text;

        // Timestamps de Discord: <t:1767067200:R>
        s = s.replace(/&lt;t:(\d+)(?::([tTdDfFR]))?&gt;/g, (_, ts, style) => {
            const st = style || "f";
            const formatted = formatDiscordTimestamp(ts, st);
            const fullTitle = escapeHtml(formatDiscordTimestamp(ts, "F"));
            return `<span class="dc-timestamp" data-ts="${ts}" data-style="${st}" title="${fullTitle}">${escapeHtml(formatted)}</span>`;
        });

        // Menciones estilo Discord: <@user>, @everyone, @here, @Usuario, #canal
        s = s.replace(/&lt;@([a-zA-Z0-9._-]+)&gt;/g, `<span class="dc-mention">@$1</span>`);
        s = s.replace(/(^|\s)(@(?:everyone|here|[A-Za-z][A-Za-z0-9._-]{2,}))/g, `$1<span class="dc-mention">$2</span>`);
        s = s.replace(/(^|\s)(#[a-z0-9-]{2,})/gi, `$1<span class="dc-mention">$2</span>`);

        // Spoilers ||texto||
        s = s.replace(/\|\|([\s\S]+?)\|\|/g, `<span class="dc-spoiler" role="button" tabindex="0" title="Clic para revelar spoiler">$1</span>`);

        // Combinaciones de formato
        s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, `<strong><em>$1</em></strong>`);
        s = s.replace(/\*\*([^*\n]+?)\*\*/g, `<strong>$1</strong>`);
        s = s.replace(/___([^_\n]+?)___/g, `<u><em>$1</em></u>`);
        s = s.replace(/__([^_\n]+?)__/g, `<u>$1</u>`);
        s = s.replace(/~~([^~\n]+?)~~/g, `<del>$1</del>`);
        s = s.replace(/\*([^*\n]+?)\*/g, `<em>$1</em>`);
        s = s.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, `$1<em>$2</em>`);

        return s;
    }

    function refreshLiveTimestamps() {
        document.querySelectorAll(".dc-timestamp[data-ts]").forEach((el) => {
            el.textContent = formatDiscordTimestamp(el.dataset.ts, el.dataset.style || "f");
        });
    }

    function bindGlobalInteractions() {
        document.addEventListener("click", (e) => {
            const spoiler = e.target.closest(".dc-spoiler");
            if (spoiler) {
                spoiler.classList.toggle("revealed");
                return;
            }
            const copyBtn = e.target.closest(".dc-code-copy");
            if (copyBtn) {
                const code = copyBtn.closest(".dc-code-block")?.querySelector("code")?.textContent || "";
                navigator.clipboard?.writeText(code).then(() => {
                    const prev = copyBtn.textContent;
                    copyBtn.textContent = "¡Copiado!";
                    setTimeout(() => { copyBtn.textContent = prev; }, 1600);
                });
            }
        });

        document.addEventListener("keydown", (e) => {
            if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("dc-spoiler")) {
                e.preventDefault();
                e.target.classList.toggle("revealed");
            }
        });

        setInterval(refreshLiveTimestamps, 30000);
    }

    bindGlobalInteractions();

    return { render, escapeHtml, safeUrl, formatDiscordTimestamp, refreshLiveTimestamps };
})();
