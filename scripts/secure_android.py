#!/usr/bin/env python3
"""Make the Android app block screenshots, screen recording and the app-switcher preview (FLAG_SECURE).
Run after `npx cap add android`. Exits 1 if it cannot patch, so a build never ships unprotected by accident."""
import pathlib, re, sys

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'mobile/android')
files = list(root.rglob('MainActivity.java'))
if len(files) != 1:
    sys.exit('secure_android: expected one MainActivity.java, found %d' % len(files))
f = files[0]
src = f.read_text()
if 'FLAG_SECURE' in src:
    print('already secure:', f); sys.exit(0)
body = '''public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
    }
}'''
new, n = re.subn(r'public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}', body, src)
if n != 1:
    sys.exit('secure_android: unexpected MainActivity layout in %s' % f)
imports = 'import android.os.Bundle;\nimport android.view.WindowManager;\n'
new = re.sub(r'(import com\.getcapacitor\.BridgeActivity;)', imports + r'\1', new, count=1)
if 'import android.os.Bundle;' not in new:
    sys.exit('secure_android: could not add imports')
f.write_text(new)
print('patched', f)
