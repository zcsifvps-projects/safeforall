// A Google map showing driving directions (Maps Embed API, free). The key is the restricted
// browser key from the server (GOOGLE_MAPS_EMBED_KEY). Without a key, nothing is shown and the
// page offers "Open in Google Maps" instead. Used by the console (route to a survivor) and by the
// survivor app (route to a police station).
export const embedUrl = (key, to, from) => {
  if (!key || !to) return null;
  const k = encodeURIComponent(key);
  return from
    ? `https://www.google.com/maps/embed/v1/directions?key=${k}&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&mode=driving`
    : `https://www.google.com/maps/embed/v1/place?key=${k}&q=${to.lat},${to.lng}&zoom=15`;
};

export default function GoogleRouteMap({ embedKey, to, from, title, className = "" }) {
  const src = embedUrl(embedKey, to, from);
  if (!src) return null;
  return (
    <iframe
      title={title || "Route on Google Maps"} src={src} loading="lazy" allowFullScreen
      referrerPolicy="no-referrer-when-downgrade"
      className={`w-full rounded-lg border bg-muted ${className}`} style={{ minHeight: 280, border: 0 }}
    />
  );
}
