#!/usr/bin/env python3
from pathlib import Path
root=Path(__file__).resolve().parents[1]
host=(root/'Docdesign5/Services/NativeHostService.cs').read_text(encoding='utf-8')
service=(root/'Docdesign5/Services/ImageDocumentService.cs').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
checks={
 'isolated native service': 'ImageDocumentService imageDocuments' in host and (root/'Docdesign5/Services/ImageDocumentService.cs').exists(),
 'persistent generated folders': all(x in service for x in ['.Docdesign/generated/pdf','.Docdesign/generated/word']),
 'chunked PDF transfer': all(x in host for x in ['beginGeneratedAsset','appendGeneratedAssetChunk','finishGeneratedAsset']) and 'writeGeneratedAsset' in bridge,
 'PDF signature validation': '"%PDF-"' in service,
 'DOCX package parts': all(x in service for x in ['[Content_Types].xml','word/document.xml','word/_rels/document.xml.rels','word/media/image1.png']),
 'lossless PNG in DOCX': 'ImageFormat.Png' in service and 'CompressionLevel.NoCompression' in service,
 'source image never deleted': 'File.Delete(source)' not in service and 'File.Move(source' not in service,
 'optional default image mode': '<option value="image">Als Bildobjekt belassen (Standard)</option>' in html,
 'remembered selection': 'docdesign.imageInsertMode.v1' in (root/'Docdesign5/ui/app.js').read_text(encoding='utf-8'),
 'context conversions': all(x in html for x in ['contextConvertImagePdfBtn','contextConvertImageWordBtn']),
}
failed=[name for name,ok in checks.items() if not ok]
if failed: raise SystemExit('FAIL: '+', '.join(failed))
print(f"PASS image document native/UI contract: {len(checks)} checks")
