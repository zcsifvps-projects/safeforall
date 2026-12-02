import { apiConfig } from "@/lib/app-params";

/**
 * Uploaded files are stored with a relative URL such as /uploads/abc.jpg.
 * In the website that resolves against the site itself. Inside the Android
 * app it would resolve against https://localhost, so when the API base is an
 * absolute URL we resolve the file URL against it instead.
 */
export function resolveFileUrl(url) {
  if (!url || typeof url !== "string") return url;
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  const base = apiConfig.apiBaseUrl || "";
  if (!/^https?:\/\//i.test(base)) return url;
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// Evidence files are private. These helpers ask the server for a short-lived
// signed link (valid ~10 minutes) before showing or opening a file.
// ---------------------------------------------------------------------------
import { useEffect, useState, createElement } from "react";
import { apiClient } from "@/api/client";

async function signedUrl(fileUrl) {
  const res = await apiClient.request("POST", "/integrations/file-link", { body: { file_url: fileUrl } });
  return resolveFileUrl(res.url);
}

export function useSignedFileUrl(fileUrl) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (fileUrl) signedUrl(fileUrl).then((u) => alive && setUrl(u)).catch(() => {});
    return () => { alive = false; };
  }, [fileUrl]);
  return url;
}

export function SecureImg({ src, ...rest }) {
  const url = useSignedFileUrl(src);
  return url ? createElement("img", { src: url, ...rest }) : createElement("div", { className: rest.className, style: { background: "rgba(128,128,128,.15)" } });
}

export function SecureMedia({ as = "video", src, ...rest }) {
  const url = useSignedFileUrl(src);
  return url ? createElement(as, { src: url, ...rest }) : null;
}

export async function openSecureFile(e, fileUrl) {
  e?.preventDefault?.();
  const w = window.open("", "_blank");
  try {
    const u = await signedUrl(fileUrl);
    if (w) w.location.href = u;
  } catch {
    if (w) w.close();
  }
}
