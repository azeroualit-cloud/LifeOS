"""Migrate the local website snapshot in memory. Never rewrite its source."""
from pathlib import Path
import re

HERE = Path(__file__).parent

# Replace only complete standalone selectors. Leave state variants and media
# queries in their original cascade, including hidden badges in #hub-fin.
RETIRED = (
    ".b99-badge",
    ".due-badge", ".due-badge.overdue", ".hub-badge", "#alerts .hub-badge",
    ".modal .form-actions button,.modal .os-form-actions button,#os-event-editor .os-form-actions button",
    ".modal .form-actions button:hover,.modal .os-form-actions button:hover",
    ".modal .form-actions button:active,.modal .os-form-actions button:active",
    ".modal .form-actions .save,.modal .form-actions button[type=submit],.modal .os-form-actions .primary,.modal .os-form-actions button[type=submit],#os-event-editor .os-form-actions button[type=submit]",
    "#admin #cat95>.form-actions button", "#dialog .modal.ff .form-actions button",
    ".modal .form-actions button",
)

def _migrate(match):
    css = match[0].replace("html:not(.sb-open) .sidebar .brand{padding:0;", "html:not(.sb-open) .sidebar .brand{display:flex;padding:0;")
    css = css.replace("html:not(.sb-open) .sidebar .nav button,html:not(.sb-open) .sidebar #admin-link{", "html:not(.sb-open) .sidebar .nav button[data-view]:not([hidden]),html:not(.sb-open) .sidebar #admin-link{display:flex;column-gap:0!important;")
    # Keep colors and active-state specificity at their original cascade position.
    def local_palette(rule):
        props = [prop for prop in rule[2].split(";") if prop and
                 prop.partition(":")[0] not in {"min-height", "padding", "border-radius", "font-size"}]
        return rule[1] + "{" + ";".join(props) + "}" if props else ""

    css = re.sub(r"(?m)(?:^|(?<=\}))(#admin #cat95 \.cat-chip|\.cat-chip|\.n98-chip)\{([^{}]*)\}",
                 local_palette, css)
    css = css.replace(".finance-tabs button{background:transparent;color:var(--section,var(--ink));padding:0 var(--s2) 0 0;font-weight:650;min-height:36px}",
                      ".finance-tabs button{background:transparent;color:var(--section,var(--ink));padding:0 var(--s2) 0 0;font-weight:650}")
    css = re.sub(r"(?m)^#movements \.mv-seg(?: button[^{}]*)?\{[^{}]*\}\n?", "", css)
    css = re.sub(r"(?m)^@media\(max-width:700px\)\{#movements \.mv-seg\{[^{}]*\}#movements \.mv-seg::-webkit-scrollbar\{[^{}]*\}\}", "", css)
    css = css.replace(".n98-qty{min-height:0;", ".n98-qty{")
    css = css.replace(".mc-seg button{white-space:nowrap;border:0;background:none;color:var(--ink-2);padding:8px 16px;min-height:36px;font:inherit;cursor:pointer}",
                      ".mc-seg button{white-space:nowrap;border:0;background:none;color:var(--ink-2);padding:8px 16px;font:inherit;cursor:pointer}")
    for selector in RETIRED:
        css = re.sub(r"(?m)(^|(?<=\}))" + re.escape(selector) + r"\{[^{}]*\}", "", css)
    css = css.replace("--lo-toolbar-target:max(var(--lo-control,var(--tap,2.75rem)),44px)",
                      "--lo-toolbar-target:max(var(--lo-control,var(--tap,2.75rem)),var(--ui-target))")
    return css.replace(".modal .form-actions .save,.modal .form-actions .primary{order:99;min-width:112px;min-height:44px}",
                       ".modal .form-actions .save,.modal .form-actions .primary{order:99;min-width:112px}")

def patch(html):
    marker = '<style id="life-shared-ui">'
    if marker in html:
        return html
    if "</head>" not in html:
        raise ValueError("Missing HTML head for shared controls")
    # Move the legacy shared navigation synchronization into its own source.
    nav_start = '      (() => {\n        let scheduled = false;\n        const sync = () => {\n          scheduled = false;\n          document.querySelectorAll(".nav button[data-view]")'
    nav_end = "      })();"
    if nav_start in html:
        if html.count(nav_start) != 1:
            raise ValueError("Ambiguous shared navigation block")
        start = html.index(nav_start)
        end = html.index(nav_end, start) + len(nav_end)
        html = html[:start] + (HERE / "navigation/active-tabs.js").read_text(encoding="utf-8-sig").strip() + html[end:]
    html = re.sub(r"<style\b[^>]*>.*?</style>", _migrate, html, flags=re.S | re.I)
    css = "\n".join((HERE / name).read_text(encoding="utf-8") for name in ("controls.css", "../features/finance/movements.css", "../features/nutrition/form.css", "../features/bloom/categories.css"))
    return html.replace("</head>", marker + "\n" + css + "\n</style>\n</head>", 1)
