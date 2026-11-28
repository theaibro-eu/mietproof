import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { checklistFor, describeProperty, getRooms } from "@/lib/engine/propertyLayout";
import { legalText } from "@/data/legalText";
import type { Entry, MetersKeys, ReportPayload } from "@/types/mietproof";

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, fontFamily: "Helvetica", color: "#1d2928" },
  title: { fontSize: 20, marginBottom: 6, fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 14, marginTop: 14, marginBottom: 6, fontFamily: "Helvetica-Bold", color: "#184536" },
  h3: { fontSize: 11, marginTop: 8, marginBottom: 4, fontFamily: "Helvetica-Bold" },
  muted: { color: "#596966" },
  pair: { flexDirection: "row", gap: 8, marginBottom: 4 },
  photoBox: { width: "48%" },
  photo: { width: "100%", height: 120, objectFit: "cover" },
  row: { flexDirection: "row", borderBottom: "1 solid #c9d1cc", paddingVertical: 3 },
  cell: { flex: 1, paddingRight: 4 },
  cellWide: { flex: 2, paddingRight: 4 },
  hash: { fontFamily: "Courier", fontSize: 8 },
  signature: { marginTop: 28, borderTop: "1 solid #1d2928", paddingTop: 4, width: "45%" },
  link: { color: "#245c4b" },
});

const classLabel: Record<string, string> = {
  PRE_EXISTING: "Bereits vorhanden / Pre-existing",
  NORMAL_WEAR: "Gewöhnliche Abnützung / Normal wear",
  NEW_DAMAGE: "Neuer Schaden / New damage",
};

const eur = (value: number) => `EUR ${value.toFixed(2)}`;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString("de-AT") : "—");

function find(entries: Entry[], room: string, itemKey: string) {
  return entries.find((e) => e.room === room && e.itemKey === itemKey);
}

function keys(m: MetersKeys | null) {
  if (!m) return "—";
  return `${m.keysCount ?? "—"} Schlüssel / keys${m.keysConfirmed ? " (bestätigt/confirmed)" : ""}`;
}

export function HandoverReportDoc({ data, role }: { data: ReportPayload; role: string }) {
  const { apartment } = data;
  return (
    <Document title="Wohnungsübergabeprotokoll / Handover protocol">
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Wohnungsübergabeprotokoll / Handover protocol</Text>
        <Text>{apartment.label}</Text>
        <Text>{apartment.address ?? ""}</Text>
        <Text style={styles.muted}>Tenant: {apartment.tenantLabel ?? "—"}</Text>
        <Text style={styles.muted}>Landlord: {apartment.landlordName ?? "—"}</Text>
        <Text style={styles.muted}>Rolle / Role: {role === "landlord" ? "Vermieter / Landlord" : "Mieter / Tenant"}</Text>
        <Text style={styles.muted}>Übergabe / Move-In locked: {date(apartment.moveInLockedAt)}</Text>
        <Text style={styles.muted}>Rückgabe / Move-Out signed: {date(apartment.moveOutLockedAt)}</Text>
        <Text style={styles.muted}>Objekt / Property: {describeProperty(apartment)}</Text>
        <Text style={styles.muted}>Erstellt / Generated: {date(data.generatedAt)}</Text>

        {checklistFor(getRooms(apartment)).map((room) => (
          <View key={room.slug}>
            <Text style={styles.h2}>{room.title}</Text>
            {room.items.map((item) => {
              const before = find(data.moveInEntries, room.slug, item.key);
              const after = find(data.moveOutEntries, room.slug, item.key);
              return (
                <View key={item.key} wrap={false}>
                  <Text style={styles.h3}>{item.label}</Text>
                  {item.kind !== "check" && (
                    <View style={styles.pair}>
                      <View style={styles.photoBox}>
                        {before?.photoUrls[0] ? <Image style={styles.photo} src={before.photoUrls[0]} /> : <Text style={styles.muted}>Kein Foto / No photo</Text>}
                        <Text style={styles.muted}>Einzug / Move-In</Text>
                      </View>
                      <View style={styles.photoBox}>
                        {after?.photoUrls.at(-1) ? <Image style={styles.photo} src={after.photoUrls.at(-1) as string} /> : <Text style={styles.muted}>Kein Foto / No photo</Text>}
                        <Text style={styles.muted}>Auszug / Move-Out</Text>
                      </View>
                    </View>
                  )}
                  {[...(before?.photoUrls.slice(1) ?? []), ...(after?.photoUrls.slice(0, -1) ?? [])].length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 4 }}>
                      {before?.photoUrls.slice(1).map((u) => <Image key={u} style={{ width: 80, height: 60, objectFit: "cover" }} src={u} />)}
                      {after?.photoUrls.slice(0, -1).map((u) => <Image key={u} style={{ width: 80, height: 60, objectFit: "cover", border: "1 solid #c45d47" }} src={u} />)}
                    </View>
                  )}
                  {item.kind !== "photo" && (
                    <Text>Funktion / Works: Einzug {before?.checkOk == null ? "—" : before.checkOk ? "Ja/Yes" : "Nein/No"} · Auszug {after?.checkOk == null ? "—" : after.checkOk ? "Ja/Yes" : "Nein/No"}</Text>
                  )}
                  {after?.classification && <Text>{classLabel[after.classification]}{after.aiDescription ? ` – ${after.aiDescription}` : ""}</Text>}
                  {after?.note && <Text style={styles.muted}>Notiz / Note: {after.note}</Text>}
                  {[before, after].map((e, i) => e?.videoUrl ? (
                    <View key={i}>
                      {e.videoThumbUrl && <Image style={{ width: 120, height: 70 }} src={e.videoThumbUrl} />}
                      <Link style={styles.link} src={e.videoUrl}>Video ({i === 0 ? "Move-In" : "Move-Out"})</Link>
                    </View>
                  ) : null)}
                </View>
              );
            })}
          </View>
        ))}

        <View wrap={false}>
          <Text style={styles.h2}>Schlüssel / Keys</Text>
          <Text>Einzug / Move-In: {keys(data.moveInKeys)}</Text>
          <Text>Auszug / Move-Out: {keys(data.moveOutKeys)}</Text>
        </View>

        <View wrap={false}>
          <Text style={styles.h2}>Zeitwert / Depreciated value</Text>
          <View style={styles.row}>
            <Text style={styles.cellWide}>Position / Item</Text>
            <Text style={styles.cell}>Forderung</Text>
            <Text style={styles.cell}>Alter/Lebensdauer</Text>
            <Text style={styles.cell}>Max.</Text>
            <Text style={styles.cellWide}>Quelle / Source</Text>
          </View>
          {data.lines.map((line) => (
            <View style={styles.row} key={line.entryId}>
              <Text style={styles.cellWide}>{line.label}</Text>
              <Text style={styles.cell}>{eur(line.quoteEur)}</Text>
              <Text style={styles.cell}>{line.ageYears} / {line.lifespanYears} J.</Text>
              <Text style={styles.cell}>{eur(line.maxFairEur)}</Text>
              {line.sourceUrl ? <Link style={{ ...styles.cellWide, ...styles.link }} src={line.sourceUrl}>{line.sourceName}</Link> : <Text style={styles.cellWide}>{line.sourceName}</Text>}
            </View>
          ))}
          {data.lines.length === 0 && <Text style={styles.muted}>Keine berechneten Positionen / No calculated items.</Text>}
          <Text style={{ marginTop: 6 }}>Forderung / Demand: {eur(data.totals.demandEur)} · Höchstens / Maximum fair: {eur(data.totals.maxFairEur)} · Differenz / Saved: {eur(data.totals.savedEur)}</Text>
        </View>

        <View wrap={false}>
          <Text style={styles.h2}>Integrität / Integrity (SHA-256)</Text>
          <Text>Move-In:</Text>
          <Text style={styles.hash}>{apartment.moveInHash ?? "—"}</Text>
          <Text>Tenant Move-Out submitted: {date(apartment.tenantMoveOutSubmittedAt)}</Text>
          <Text style={styles.hash}>{apartment.tenantMoveOutHash ?? "—"}</Text>
          <Text>Move-Out (landlord review):</Text>
          <Text style={styles.hash}>{apartment.moveOutHash ?? "—"}</Text>
        </View>

        <View wrap={false}>
          <Text style={styles.h2}>Rechtliche Hinweise / Legal notes</Text>
          {[legalText.de.abgb1109, legalText.de.abgb1111, legalText.de.mrg16b, legalText.de.normalWear].map((t) => <Text key={t} style={{ marginBottom: 3 }}>{t}</Text>)}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={styles.signature}>Mieter / Tenant</Text>
            <Text style={styles.signature}>Vermieter / Landlord</Text>
          </View>
          <Text style={styles.signature}>Zeuge / Witness</Text>
          <Text style={{ ...styles.muted, marginTop: 14 }}>{legalText.de.disclaimer}</Text>
          <Text style={styles.muted}>{legalText.en.disclaimer}</Text>
        </View>
      </Page>
    </Document>
  );
}
