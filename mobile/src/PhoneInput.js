import React, { useEffect, useState } from "react";
import { View, Pressable, TextInput } from "react-native";
import { ChevronDown, Search, Check } from "lucide-react-native";
import { Text, Sheet, Label } from "./ui";
import { C } from "./theme";
import { COUNTRIES, parsePhone, formatNational, cleanNational, toE164 } from "./phone";

// value is the full international number (+260977951539). onChange gets the new full number.
export default function PhoneInput({ label = "Phone number", value, onChange }) {
  const init = parsePhone(value);
  const [country, setCountry] = useState(init.country); const [national, setNational] = useState(init.national);
  const [open, setOpen] = useState(false); const [q, setQ] = useState("");
  // If the number is filled in from outside (for example, from your phone's contacts), follow it.
  useEffect(() => { if ((value || "") !== toE164(country, national)) { const p = parsePhone(value); setCountry(p.country); setNational(p.national); } }, [value]);

  const type = (t) => { const n = cleanNational(t, country); setNational(n); onChange?.(toE164(country, n)); };
  const pick = (c) => { setCountry(c); setOpen(false); setQ(""); onChange?.(toE164(c, national)); };
  const list = COUNTRIES.filter((c) => !q.trim() || c.n.toLowerCase().includes(q.trim().toLowerCase()) || c.d.startsWith(q.trim().replace("+", "")));

  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Label>{label}</Label> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => setOpen(true)} accessibilityLabel="Choose country code" style={({ pressed }) => ({ height: 52, paddingHorizontal: 12, borderRadius: 14, backgroundColor: C.input, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.7 : 1 })}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: C.muted }}>{country.c}</Text>
          <Text style={{ fontSize: 17, fontWeight: "600" }}>+{country.d}</Text>
          <ChevronDown size={16} color={C.muted} />
        </Pressable>
        <TextInput value={formatNational(national, country)} onChangeText={type} keyboardType="phone-pad" placeholder={country.c === "ZM" ? "97 123 4567" : "Phone number"} placeholderTextColor={C.muted} selectionColor={C.primary}
          style={{ flex: 1, height: 52, borderRadius: 14, backgroundColor: C.input, color: C.text, paddingHorizontal: 16, fontSize: 18, letterSpacing: 0.5 }} />
      </View>
      {national ? <Text style={{ color: C.muted, fontSize: 13, marginTop: 6, marginLeft: 2 }}>Will be sent to +{country.d} {formatNational(national, country)}</Text> : null}

      <Sheet visible={open} onClose={() => { setOpen(false); setQ(""); }} title="Country code">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.input, borderRadius: 14, height: 50, paddingHorizontal: 14, marginBottom: 8 }}>
          <Search size={20} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search country or code" placeholderTextColor={C.muted} selectionColor={C.primary} style={{ flex: 1, color: C.text, fontSize: 17, height: 50 }} />
        </View>
        {list.map((c) => (
          <Pressable key={c.c} onPress={() => pick(c)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ flex: 1, fontSize: 17 }}>{c.n}</Text>
            <Text style={{ fontSize: 16, color: C.muted, marginRight: c.c === country.c ? 10 : 0 }}>+{c.d}</Text>
            {c.c === country.c ? <Check size={18} color={C.primary} /> : null}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}
