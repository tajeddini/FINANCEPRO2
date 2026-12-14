import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const appDirectory = resolve("android/app");
const gradlePath = resolve(appDirectory, "build.gradle");
const manifestPath = resolve(appDirectory, "src/main/AndroidManifest.xml");
const shortcutsPath = resolve(appDirectory, "src/main/res/xml/shortcuts.xml");

const gradle = await readFile(gradlePath, "utf8");
const namespace = gradle.match(/^\s*namespace\s*=?\s*['"]([^'"]+)['"]/m)?.[1]
  ?? gradle.match(/^\s*applicationId\s*=?\s*['"]([^'"]+)['"]/m)?.[1];
if (!namespace) throw new Error(`Could not determine Android application namespace from ${gradlePath}.`);

let manifest = await readFile(manifestPath, "utf8");
if (!manifest.includes('android:name="android.app.shortcuts"')) {
  if (!/<application\b/.test(manifest)) throw new Error(`Could not find <application> in ${manifestPath}.`);
  manifest = manifest.replace(
    /<\/application>/,
    '    <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />\n  </application>',
  );
}

if (!manifest.includes('android:scheme="financepro"')) {
  const activityTag = manifest.match(/<activity\b(?=[^>]*android:name=["'][^"']*MainActivity["'])[^>]*>/);
  if (!activityTag) throw new Error(`Could not find the MainActivity declaration in ${manifestPath}.`);
  const intentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="financepro" android:host="app" />
            </intent-filter>`;
  manifest = manifest.replace(activityTag[0], `${activityTag[0]}${intentFilter}`);
}

const shortcuts = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="quick-add"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="ثبت هزینه"
        android:shortcutLongLabel="ثبت تراکنش جدید">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="${namespace}"
            android:targetClass="${namespace}.MainActivity"
            android:data="financepro://app/?action=quick-add" />
    </shortcut>
    <shortcut
        android:shortcutId="daily-tasks"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="کارهای امروز"
        android:shortcutLongLabel="کارهای امروز">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="${namespace}"
            android:targetClass="${namespace}.MainActivity"
            android:data="financepro://app/?page=daily" />
    </shortcut>
</shortcuts>
`;

await mkdir(dirname(shortcutsPath), { recursive: true });
await writeFile(manifestPath, manifest);
await writeFile(shortcutsPath, shortcuts);
console.log("Added Android launcher shortcuts.");
