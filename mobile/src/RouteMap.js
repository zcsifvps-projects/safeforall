// A Google map with driving directions inside the app (Maps Embed API, free). The key is the
// restricted browser key from the server (GOOGLE_MAPS_EMBED_KEY); without one, nothing is shown
// and the screen's "Directions" button opens Google Maps instead. Links inside the map open in
// Google Maps or the browser, never inside the app.
import React from "react";
import { View, Linking } from "react-native";
import { WebView } from "react-native-webview";
import { C } from "./theme";

export const embedUrl = (key, to, from) => {
  if (!key || !to) return null;
  const k = encodeURIComponent(key);
  return from
    ? `https://www.google.com/maps/embed/v1/directions?key=${k}&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&mode=driving`
    : `https://www.google.com/maps/embed/v1/place?key=${k}&q=${to.lat},${to.lng}&zoom=15`;
};

export default function RouteMap({ embedKey, to, from, height = 260 }) {
  const uri = embedUrl(embedKey, to, from);
  if (!uri) return null;
  return (
    <View style={{ height, borderRadius: 16, overflow: "hidden", backgroundColor: C.mutedBg, marginBottom: 12 }}>
      <WebView
        source={{ uri }}
        originWhitelist={["https://*"]}
        javaScriptEnabled domStorageEnabled={false} incognito
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) => {
          if (req.url.startsWith("https://www.google.com/maps/embed")) return true;
          if (/^https:\/\//.test(req.url)) Linking.openURL(req.url).catch(() => {});
          return false;
        }}
        accessibilityLabel="Map with the route"
      />
    </View>
  );
}
