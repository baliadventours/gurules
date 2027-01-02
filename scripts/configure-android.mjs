import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');

if (!fs.existsSync(androidDir)) {
  console.error('Folder android/ belum ada. Jalankan "npx cap add android" terlebih dahulu.');
  process.exit(1);
}

// 1. Harden AndroidManifest.xml & add Camera / Gallery permissions
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  manifest = manifest.replace(/android:allowBackup="true"/g, 'android:allowBackup="false"');

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      /<application\b/,
      '<application\n        android:usesCleartextTraffic="false"'
    );
  }

  const permissionsToAdd = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  ];

  const missingPermissions = permissionsToAdd.filter((entry) => {
    const nameMatch = entry.match(/android:name="([^"]+)"/);
    return nameMatch ? !manifest.includes(nameMatch[1]) : false;
  });

  if (missingPermissions.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missingPermissions.join('\n    ')}\n</manifest>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Updated AndroidManifest.xml with camera/gallery permissions and security flags.');
}

// 2. Patch android/app/build.gradle for dynamic versionCode/versionName + Play Store release signing
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');

  // Allow overriding versionCode & versionName via -PappVersionCode=... -PappVersionName=...
  gradle = gradle.replace(
    /versionCode\s+\d+/,
    'versionCode (project.hasProperty("appVersionCode") ? project.property("appVersionCode").toInteger() : 1)'
  );
  gradle = gradle.replace(
    /versionName\s+"[^"]+"/,
    'versionName (project.hasProperty("appVersionName") ? project.property("appVersionName").toString() : "1.0.0")'
  );

  // Inject signingConfigs.release reading from environment variables (never hardcoded secrets)
  if (!gradle.includes('signingConfigs {')) {
    const signingBlock = `    signingConfigs {
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath != null && !ksPath.trim().isEmpty()) {
                storeFile file(ksPath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {`;

    gradle = gradle.replace(/    buildTypes\s*\{/, signingBlock);
  }

  if (!gradle.includes('signingConfig signingConfigs.release')) {
    gradle = gradle.replace(
      /(release\s*\{[\s\S]*?minifyEnabled\s+\w+)/,
      `$1
            if (System.getenv("ANDROID_KEYSTORE_PATH") != null && !System.getenv("ANDROID_KEYSTORE_PATH").trim().isEmpty()) {
                signingConfig signingConfigs.release
            }`
    );
  }

  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log('Updated android/app/build.gradle with version overrides and release signing config.');
}
