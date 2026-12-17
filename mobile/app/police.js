// Nearest police stations: the three closest to where the survivor is, with the driving time, a
// Google map of the route, and buttons to call or get directions. Location is asked for only
// when they open this screen, and isn't saved (Google works out the driving time).
// See backend/src/routes/stations.js (nearestStations).
import React, { useCallback, useEffect, useState } from "react";
import { View, Pressable, Linking } from "react-native";
import { ChevronDown, Phone, Navigation } from "lucide-react-native";
import { api } from "../src/api";
import { enableForeground, currentPosition } from "../src/location";
import { Screen, Text, P, Card, Btn, Err } from "../src/ui";
import RouteMap from "../src/RouteMap";
import { C } from "../src/theme";

export default function Police() {
  const [state, setState] = useState({ status: "locating" });
  const [openId, setOpenId] = useState(null);

  const find = useCallback(async () => {
    setState({ status: "locating" });
    const perm = await enableForeground().catch(() => null);
    if (!perm?.granted) { setState({ status: "error", message: "Allow location for BEKA to see the stations nearest you." }); return; }
    const pos = await currentPosition(15000);
    if (!pos) { setState({ status: "error", message: "Couldn't find where you are. Go outside or near a window and try again." }); return; }
    const here = { lat: pos.latitude, lng: pos.longitude };
    try {
      const r = await api("POST", "/functions/nearestStations", here);
      setState({ status: "done", here, ...r });
      setOpenId(r.stations[0]?.id || null);
    } catch {
      setState({ status: "error", message: "Couldn't find stations just now. Check your connection and try again." });
    }
  }, []);
  useEffect(() => { find(); }, [find]);

  return (
    <Screen title="Nearest police" back onRefresh={find} refreshing={state.status === "locating"}>
      <P>The police stations closest to you, how long it takes to drive there, and the way.</P>
      {state.status === "locating" ? <P>Finding where you are…</P> : null}
      {state.status === "error" ? (<><Err>{state.message}</Err><Btn title="Try again" onPress={find} /></>) : null}
      {state.status === "done" && state.stations.length === 0 ? (
        <Card><Text>No police stations have been added near you yet. In an emergency, use the HELP button or call 991.</Text></Card>
      ) : null}
      {state.status === "done" ? state.stations.map((s) => {
        const open = openId === s.id;
        return (
          <Card key={s.id} style={{ padding: 0 }}>
            <Pressable onPress={() => setOpenId(open ? null : s.id)} accessibilityRole="button" accessibilityState={{ expanded: open }}
              style={{ flexDirection: "row", alignItems: "center", padding: 16, gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: "600" }} numberOfLines={2}>{s.name}</Text>
                <Text style={{ color: C.muted, marginTop: 2 }}>{s.driving_minutes != null ? `${s.driving_minutes} min drive · ${s.driving_km} km` : `${s.straight_km} km away`}</Text>
              </View>
              <ChevronDown size={20} color={C.muted} style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
            </Pressable>
            {open ? (
              <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
                {s.address ? <P style={{ marginBottom: 10 }}>{s.address}</P> : null}
                <RouteMap embedKey={state.embed_key} to={s} from={state.here} />
                {s.phone ? <Btn title={`Call ${s.phone}`} icon={<Phone size={18} color="#fff" />} onPress={() => Linking.openURL(`tel:${s.phone.replace(/[^\d+]/g, "")}`)} /> : null}
                <Btn title="Directions" kind={s.phone ? "ghost" : "primary"} icon={<Navigation size={18} color={s.phone ? C.text : "#fff"} />} onPress={() => Linking.openURL(s.navigate_url)} />
              </View>
            ) : null}
          </Card>
        );
      }) : null}
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>Your location is used only for this search and isn't saved.</Text>
    </Screen>
  );
}
