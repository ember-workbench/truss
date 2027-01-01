"""Makes the mock-up pages again.

python3 docs/_design/mockup-src/gen.py docs/_design/mockup-src <folder of the one-pager>
"""

import re
import subprocess
import sys
from pathlib import Path

from truss_css import CSS
from truss_pages1 import PAGES as PAGES1
from truss_pages2 import PAGES as PAGES2
from truss_pages3 import PAGES as PAGES3

CONTENT = re.compile(r"<!-- skillsaw:content -->.*?<!-- /skillsaw:content -->", re.DOTALL)


def with_slot(page, name, end_tag):
    """Adds the empty slot `name` before `end_tag` when the page does not have it."""
    if f"<!-- skillsaw:{name} -->" in page:
        return page
    slot = f"<!-- skillsaw:{name} --><!-- /skillsaw:{name} -->"
    return page.replace(end_tag, f"{slot}\n{end_tag}", 1)


def state_button(key, label):
    """A button that sets one state (`key`), or some parts (`part:state part:state`)."""
    if " " not in key:
        return f'<button class="t-btn small" data-set="{key}">{label}</button>'
    pairs = (pair.split(":") for pair in key.split())
    calls = ";".join(f"window.skillsawUi.set('{part}','{state}')" for part, state in pairs)
    return f'<button class="t-btn small" onclick="{calls}">{label}</button>'


def boot_script(page):
    """Sets the first state of the page, and marks its link in the navigation."""
    return (
        f"<script>document.body.dataset.start={page['start']!r};"
        f"document.querySelectorAll('a[href=\"{page['nav']}\"]').forEach("
        'a=>{a.setAttribute("data-active","true");a.setAttribute("aria-current","page")})</script>'
    )


def banner_of(page):
    label, text, states = page["banner"]
    buttons = "".join(state_button(key, name) for key, name in states)
    return (
        f'<div class="ui-banner"><strong>{label}</strong><p>{text}</p><div class="ui-states">'
        f'{buttons}<button class="t-btn small" data-reset>Reset</button></div></div>'
    )


def write_page(path, page):
    """Writes the page with the skillsaw CLI, then puts its content in. Gives the page."""
    command = ["npx", "@skillsaw/cli", "design", "mockup", str(path), "--title", page["title"]]
    subprocess.run([*command, "--force"], check=True, capture_output=True)
    html = with_slot(path.read_text(encoding="utf-8"), "style", "</head>")
    html = with_slot(html, "script", "</body>")
    content = boot_script(page) + CSS + banner_of(page) + page["html"]
    slot = f"<!-- skillsaw:content -->\n{content}\n<!-- /skillsaw:content -->"
    html = CONTENT.sub(lambda _: slot, html)
    path.write_text(html, encoding="utf-8")
    return html


def main():
    folder = Path(sys.argv[2]) / "ui"
    for name, page in {**PAGES1, **PAGES2, **PAGES3}.items():
        print(name, len(write_page(folder / f"{name}.html", page)))


if __name__ == "__main__":
    main()
