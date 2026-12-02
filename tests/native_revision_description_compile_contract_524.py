from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
host = (root / 'Docdesign5/Services/NativeHostService.cs').read_text(encoding='utf-8')
start = host.index('private JsonObject FreezeRevision')
end = host.index('private static void ValidateFrozenPdf', start)
freeze = host[start:end]

# The request's overall revision description is read once into a scoped local and
# then copied consistently to both the frozen record and revision model.
assert 'string revisionDescription = GetString(args, "description");' in freeze
assert 'record["description"] = revisionDescription;' in freeze
assert 'revisionObject["description"] = revisionDescription;' in freeze
assert freeze.count('revisionDescription') == 3

# Strip comments and string literals before checking for the exact formerly
# unresolved lower-case identifier that caused CS0103 at all three call sites.
code_only = re.sub(
    r'//.*?$|/\*.*?\*/|@?"(?:\\.|""|[^"])*"',
    '',
    freeze,
    flags=re.MULTILINE | re.DOTALL,
)
assert not re.search(r'(?<![A-Za-z0-9_])description(?![A-Za-z0-9_])', code_only)

# Preserve the 5.2.4 JsonNode-parent ownership fix while changing the variable.
assert 'var freshRevisions = new JsonArray();' in freeze
assert 'candidateRecord = item.DeepClone().AsObject();' in freeze
assert 'freshRevisions.Add(item.DeepClone());' in freeze
assert 'revisionObject["revisions"] = freshRevisions;' in freeze

print({
    'ok': True,
    'revisionDescriptionReferences': 3,
    'unresolvedDescriptionIdentifiers': 0,
    'freshRevisionNodesPreserved': True,
})
