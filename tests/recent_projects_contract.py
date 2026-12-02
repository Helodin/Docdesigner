from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
checks = {
    "ProjectService": ("Docdesign5/Services/ProjectService.cs", [
        'recent-projects.json', 'ListRecentProjects', 'OpenRecentProject',
        'RemoveRecentProject', 'ScanProjectLibrary', 'ProjectLibraryRoot',
        'lastOpenedUtc', 'lastEditedUtc', 'missing', 'depth >= 8', 'found < 500'
    ]),
    "NativeHost": ("Docdesign5/Services/NativeHostService.cs", [
        'listRecentProjects', 'openRecentProject', 'removeRecentProject',
        'selectProjectLibraryRoot', 'scanProjectLibrary'
    ]),
    "Bridge": ("Docdesign5/ui/bridge.js", [
        'listRecentProjects', 'openRecentProject', 'removeRecentProject',
        'selectProjectLibraryRoot', 'scanProjectLibrary'
    ]),
    "UI": ("Docdesign5/ui/index.html", [
        'Zuletzt bearbeitete Projekte', 'recentProjectsList',
        'projectLibraryRootLabel', 'selectProjectLibraryRootBtn', 'scanProjectLibraryBtn',
        'previewSourceBookmarksVisible', 'Quell-Lesezeichen anzeigen',
        'entryShowSourceBookmarksInToc', 'entrySourceTocDepth',
        'sourceTocBookmarkCatalog', 'Quell-Lesezeichen im Inhaltsverzeichnis anzeigen'
    ]),
    "Contents behavior": ("Docdesign5/ui/app.js", [
        'previewSourceBookmarksVisible', 'item.sourceBookmark',
        "docdesign.previewSourceBookmarksVisible.v1"
    ]),
    "Visible source TOC": ("Docdesign5/ui/browser_compiler.js", [
        'visibleTocOutline', 'tocTargetsFor', 'tocIterationCount',
        '__sourcetoc:', 'logical.labelsByFinalPage'
    ]),
}
for name, (relative, needles) in checks.items():
    text = (root / relative).read_text(encoding="utf-8")
    missing = [needle for needle in needles if needle not in text]
    if missing:
        raise SystemExit(f"{name}: missing {missing}")
    print(f"PASS {name}: {len(needles)} contract markers")

app = (root / "Docdesign5/ui/app.js").read_text(encoding="utf-8")
html = (root / "Docdesign5/ui/index.html").read_text(encoding="utf-8")
referenced = set(re.findall(r"\$\(['\"]([^'\"]+)['\"]\)", app))
defined = set(re.findall(r"\bid=[\"']([^\"']+)[\"']", html))
missing_ids = sorted(referenced - defined)
if missing_ids:
    raise SystemExit(f"UI IDs missing from HTML: {missing_ids}")
print(f"PASS UI ID integrity: {len(referenced)} referenced IDs")
