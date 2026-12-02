// Run from the mobile/ folder:  node patch-app-json.js
// Brings app.json up to what the Google Play and Apple App Store expect. Safe to run again.
// It keeps your apiUrl and EAS project id.
const fs = require("fs");
const a = JSON.parse(fs.readFileSync("app.json", "utf8")); const e = a.expo;

e.userInterfaceStyle = "automatic";
if (e.splash) e.splash.backgroundColor = "#0a0200";

// ---- Android -------------------------------------------------------------------------------
e.android = e.android || {};
if (e.android.adaptiveIcon) e.android.adaptiveIcon.backgroundColor = "#f05a08";
// Not used by the app, so not requested. Google reviews every permission a store build asks for.
const blocked = new Set(e.android.blockedPermissions || []);
["android.permission.WRITE_CONTACTS", "android.permission.READ_CONTACTS", "android.permission.POST_NOTIFICATIONS"].forEach((p) => blocked.add(p));
e.android.blockedPermissions = [...blocked];
e.android.permissions = (e.android.permissions || []).filter((p) => !["POST_NOTIFICATIONS", "USE_FINGERPRINT", "READ_CONTACTS"].includes(p));

// ---- iOS -----------------------------------------------------------------------------------
e.ios = e.ios || {};
e.ios.bundleIdentifier = e.ios.bundleIdentifier || "online.safe4all.beka";
e.ios.supportsTablet = false;
e.ios.infoPlist = e.ios.infoPlist || {};
const ip = e.ios.infoPlist;
ip.ITSAppUsesNonExemptEncryption = false; // we only use the encryption built into iOS and HTTPS
ip.UIBackgroundModes = (ip.UIBackgroundModes || []).filter((m) => m !== "remote-notification"); // push is not set up yet
// Apple requires a reason for every "required reason" system API that the app or its libraries use.
e.ios.privacyManifests = {
  NSPrivacyAccessedAPITypes: [
    { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
    { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1", "0A2A.1", "3B52.1"] },
    { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
    { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1", "85F4.1"] },
  ],
};

// ---- Plugins -------------------------------------------------------------------------------
e.plugins = e.plugins || [];
if (!e.plugins.some((x) => (Array.isArray(x) ? x[0] : x) === "expo-contacts"))
  e.plugins.push(["expo-contacts", { contactsPermission: "BEKA only opens the phone's contact chooser when you pick someone to add as an emergency contact." }]);

fs.writeFileSync("app.json", JSON.stringify(a, null, 2) + "\n");
console.log("app.json updated.");
console.log("  apiUrl     :", e.extra?.apiUrl);
console.log("  EAS project:", e.extra?.eas?.projectId);
console.log("  Android id :", e.android.package, "| iOS id:", e.ios.bundleIdentifier);
