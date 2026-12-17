// "Nearest police stations" for survivors: the three closest stations to where they are, with the
// driving time, a Google map of the route, and buttons to call or get directions. Location is
// asked for only when they press the button, and isn't saved (Google works out the driving time).
// See backend/src/routes/stations.js (nearestStations).
import { useState } from "react";
import { MapPin, Phone, Navigation, ChevronDown, ShieldAlert, Loader2 } from "lucide-react";
import { apiClient } from "@/api/client";
import GoogleRouteMap from "@/components/GoogleRouteMap";

const action = "flex gap-2 justify-center items-center font-semibold rounded-2xl p-3.5 ";

export default function NearestPolice() {
  const [state, setState] = useState({ status: "idle" });
  const [openId, setOpenId] = useState(null);

  const find = () => {
    if (!navigator.geolocation) { setState({ status: "error", message: "This device can't share its location." }); return; }
    setState({ status: "locating" });
    navigator.geolocation.getCurrentPosition(async (p) => {
      const here = { lat: p.coords.latitude, lng: p.coords.longitude };
      try {
        const r = await apiClient.functions.invoke("nearestStations", here).then((x) => x.data);
        setState({ status: "done", here, ...r });
        setOpenId(r.stations[0]?.id || null);
      } catch {
        setState({ status: "error", message: "Couldn't find stations just now. Check your connection and try again." });
      }
    }, () => setState({ status: "error", message: "Allow location for this app to see the stations nearest you." }), { enableHighAccuracy: true, timeout: 20000 });
  };

  return (
    <section className="rounded-[20px] bg-card p-4 space-y-3" aria-labelledby="nearest-police">
      <div className="flex items-center gap-3">
        <span className="p-2.5 rounded-full" style={{ backgroundColor: "#3b82f61a", color: "#3b82f6" }}><ShieldAlert size={20} /></span>
        <div className="flex-1">
          <h2 id="nearest-police" className="text-[17px] font-semibold">Nearest police stations</h2>
          <p className="text-sm text-muted-foreground">With the way there and how long it takes</p>
        </div>
      </div>
      {state.status === "idle" || state.status === "error" ? (<>
        {state.message ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{state.message}</p> : null}
        <button type="button" onClick={find} className={action + "w-full bg-primary text-white"}><MapPin size={20} />Find stations near me</button>
        <p className="text-xs text-muted-foreground">Your location is used only for this search and isn't saved.</p>
      </>) : state.status === "locating" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 size={16} className="animate-spin" />Finding where you are…</p>
      ) : state.stations.length === 0 ? (
        <p className="text-sm">No police stations have been added near you yet. In an emergency, use the HELP button or call 991.</p>
      ) : (
        <ul className="divide-y -mx-4">
          {state.stations.map((s) => {
            const open = openId === s.id;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => setOpenId(open ? null : s.id)} aria-expanded={open} className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-muted">
                  <span className="flex-1 min-w-0">
                    <strong className="block font-semibold truncate">{s.name}</strong>
                    <span className="block text-sm text-muted-foreground">
                      {s.driving_minutes != null ? `${s.driving_minutes} min drive · ${s.driving_km} km` : `${s.straight_km} km away`}
                    </span>
                  </span>
                  <ChevronDown size={18} className={`text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open ? (
                  <div className="px-4 pb-4 space-y-3">
                    {s.address ? <p className="text-sm text-muted-foreground">{s.address}</p> : null}
                    <GoogleRouteMap embedKey={state.embed_key} to={s} from={state.here} title={`Route to ${s.name}`} />
                    <div className="grid grid-cols-2 gap-2">
                      {s.phone ? <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className={action + "bg-primary text-white"}><Phone size={18} />Call</a> : null}
                      <a href={s.navigate_url} target="_blank" rel="noreferrer" className={action + "bg-muted" + (s.phone ? "" : " col-span-2")}><Navigation size={18} />Directions</a>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
