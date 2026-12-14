import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const appDirectory = resolve("android/app");
const gradlePath = resolve(appDirectory, "build.gradle");
const manifestPath = resolve(appDirectory, "src/main/AndroidManifest.xml");
const shortcutsPath = resolve(appDirectory, "src/main/res/xml/shortcuts.xml");
const shortcutLabelsPath = resolve(appDirectory, "src/main/res/values/shortcut_labels.xml");

const gradle = await readFile(gradlePath, "utf8");
const namespace = gradle.match(/^\s*namespace\s*=?\s*['"]([^'"]+)['"]/m)?.[1]
  ?? gradle.match(/^\s*applicationId\s*=?\s*['"]([^'"]+)['"]/m)?.[1];
if (!namespace) throw new Error(`Could not determine Android application namespace from ${gradlePath}.`);

let manifest = await readFile(manifestPath, "utf8");
manifest = manifest.replace(
  /^\s*<meta-data\b[^>]*android:name="android\.app\.shortcuts"[^>]*\/>\s*\n?/gm,
  "",
);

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

const mainActivity = manifest.match(/<activity\b[^>]*android:name=["'][^"']*MainActivity["'][^>]*>[\s\S]*?<\/activity>/);
if (!mainActivity) throw new Error(`Could not find the MainActivity <activity> block in ${manifestPath}.`);
if (!mainActivity[0].includes('android:name="android.app.shortcuts"')) {
  const shortcutMetaData = '            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />';
  const withMetaData = mainActivity[0].replace(/<\/activity>\s*$/, `${shortcutMetaData}\n        </activity>`);
  manifest = manifest.replace(mainActivity[0], withMetaData);
}

const shortcuts = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="latest-sms"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/shortcut_latest_sms_short"
        android:shortcutLongLabel="@string/shortcut_latest_sms_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="${namespace}"
            android:targetClass="${namespace}.MainActivity"
            android:data="financepro://app/?action=latest-sms" />
    </shortcut>
    <shortcut
        android:shortcutId="daily-tasks"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/shortcut_daily_short"
        android:shortcutLongLabel="@string/shortcut_daily_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="${namespace}"
            android:targetClass="${namespace}.MainActivity"
            android:data="financepro://app/?page=daily" />
    </shortcut>
</shortcuts>
`;

const shortcutLabels = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="shortcut_latest_sms_short">ثبت از پیامک</string>
    <string name="shortcut_latest_sms_long">ثبت از آخرین پیامک</string>
    <string name="shortcut_daily_short">کارهای امروز</string>
    <string name="shortcut_daily_long">کارهای امروز</string>
</resources>
`;

await Promise.all([
  mkdir(dirname(shortcutsPath), { recursive: true }),
  mkdir(dirname(shortcutLabelsPath), { recursive: true }),
]);
await writeFile(manifestPath, manifest);
await writeFile(shortcutsPath, shortcuts);
await writeFile(shortcutLabelsPath, shortcutLabels);
console.log("Added Android launcher shortcuts.");
