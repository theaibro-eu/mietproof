import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { checklistFor, describeProperty, getRooms } from "@/lib/engine/propertyLayout";
import { stampsForPhotos } from "@/lib/engine/evidence";
import { legalText } from "@/data/legalText";
import type { Entry, MetersKeys, ReportDamage, ReportPayload } from "@/types/mietproof";

const FOOTER = "AI suggestions were reviewed and confirmed by the user. Amounts are calculated by rules, not by AI.";
const rangeEur = ([a, b]: [number, number]) => (a === b ? `EUR ${a.toFixed(2)}` : `EUR ${a.toFixed(2)}–${b.toFixed(2)}`);

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingHorizontal: 36, paddingBottom: 56, fontSize: 10, fontFamily: "Helvetica", color: "#1d2928" },
  title: { fontSize: 20, marginBottom: 6, fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 14, marginTop: 14, marginBottom: 6, fontFamily: "Helvetica-Bold", color: "#1e3a8a" },
  h3: { fontSize: 11, marginTop: 8, marginBottom: 4, fontFamily: "Helvetica-Bold" },
  muted: { color: "#4b5563" },
  pair: { flexDirection: "row", gap: 8, marginBottom: 4 },
  photoBox: { width: "48%" },
  photo: { width: "100%", height: 120, objectFit: "cover" },
  framed: { position: "relative", width: "100%" },
  natural: { width: "100%" },
  box: { position: "absolute", borderWidth: 2, borderColor: "#d34b3c", borderStyle: "solid" },
  crop: { width: 110, height: 110, objectFit: "contain", backgroundColor: "#111111" },
  row: { flexDirection: "row", borderBottom: "1 solid #c9d1cc", paddingVertical: 3 },
  cell: { flex: 1, paddingRight: 4 },
  cellWide: { flex: 2, paddingRight: 4 },
  hash: { fontFamily: "Courier", fontSize: 7 },
  damage: { marginTop: 10, padding: 8, border: "1 solid #c9d1cc", borderRadius: 4 },
  stamp: { color: "#6b4b00", fontFamily: "Helvetica-Bold", fontSize: 8 },
  signature: { marginTop: 28, borderTop: "1 solid #1d2928", paddingTop: 4, width: "45%" },
  link: { color: "#1e3a8a" },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: "#4b5563", borderTop: "0.5 solid #c9d1cc", paddingTop: 4 },
});

const classLabel: Record<string, string> = {
  PRE_EXISTING: "Bereits vorhanden / Pre-existing",
  NORMAL_WEAR: "Gewöhnliche Abnützung / Normal wear",
  NEW_DAMAGE: "Neuer Schaden / New damage",
};

const eur = (value: number) => `EUR ${value.toFixed(2)}`;
const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("de-AT") : "—");

function find(entries: Entry[], room: string, itemKey: string) {
  return entries.find((e) => e.room === room && e.itemKey === itemKey);
}

function keys(m: MetersKeys | null) {
  if (!m) return "—";
  return `${m.keysCount ?? "—"}${m.keysConfirmed ? " (bestätigt / confirmed)" : " (nicht bestätigt / not confirmed)"}`;
}

function Footer() {
  return (
    <View style={styles.footer} fixed>
      <Text style={{ width: "85%" }}>{FOOTER}</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
}

function BoxedPhoto({ url, box }: { url: string; box: [number, number, number, number] }) {
  const [ymin, xmin, ymax, xmax] = box;
  return (
    <View style={styles.framed}>
      <Image style={styles.natural} src={url} />
      <View style={{ ...styles.box, top: `${ymin / 10}%`, left: `${xmin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` }} />
    </View>
  );
}

function DamageBlock({ damage, index }: { damage: ReportDamage; index: number }) {
  const { finding, line, response } = damage;
  return (
    <View style={styles.damage} wrap={false}>
      <Text style={styles.h3}>{index + 1}. {damage.label}</Text>
      <View style={styles.pair}>
        <View style={{ width: "36%" }}>
          {damage.beforeUrl ? <Image style={styles.natural} src={damage.beforeUrl} /> : <Text style={styles.muted}>Kein Foto / No photo</Text>}
          <Text style={styles.muted}>Einzug / Move-In</Text>
        </View>
        <View style={{ width: "36%" }}>
          {damage.afterUrl ? <BoxedPhoto url={damage.afterUrl} box={finding.box} /> : <Text style={styles.muted}>Kein Foto / No photo</Text>}
          <Text style={styles.muted}>Auszug / Move-Out ({damage.submittedBy === "tenant" ? "tenant photo" : "landlord photo"})</Text>
        </View>
        <View style={{ width: "24%" }}>
          {finding.cropUrl ? <Image style={styles.crop} src={finding.cropUrl} /> : <Text style={styles.muted}>No crop</Text>}
          <Text style={styles.muted}>Ausschnitt / Crop</Text>
        </View>
      </View>
      <Text>Schaden / Damage: {finding.damageLabel ?? finding.neutralDescription}</Text>
      <Text>Einstufung / Classification: {classLabel[finding.classification]}</Text>
      {finding.severity && <Text>Schweregrad / Severity: {finding.severity}</Text>}
      {finding.locationDescription && <Text>Ort / Location: {finding.locationDescription}</Text>}
      {finding.expertSuggestion && <Text>Fachliche Empfehlung / Expert suggestion: {finding.expertSuggestion}</Text>}
      {finding.repairPlan && (
        <View style={{ marginTop: 3 }}>
          <Text>Reparatur / Repair ({finding.repairPlan.trade}, {finding.repairPlan.estimatedLaborHours} h, {finding.repairPlan.quantity} {finding.repairPlan.unit}):</Text>
          {finding.repairPlan.whatIsRequired.map((step, i) => <Text key={`${step}-${i}`} style={{ marginLeft: 8 }}>{i + 1}. {step}</Text>)}
          {finding.repairPlan.materialsNeeded.length > 0 && <Text style={styles.muted}>Material / Materials: {finding.repairPlan.materialsNeeded.join(", ")}</Text>}
        </View>
      )}
      <Text>Kostenquelle / Cost source: {damage.costSourceDetail ?? "—"}</Text>
      <Text>Abzug / Deduction: {damage.deductionReason}</Text>
      {damage.deductionSteps.map((s) => <Text key={s} style={{ fontFamily: "Courier" }}>{s}</Text>)}
      <Text>Antwort Mieter / Tenant response: {response ? `${response.response === "accepted" ? "akzeptiert / accepted" : "bestritten / disputed"}${response.comment ? ` – ${response.comment}` : ""}${response.counterAmountEur != null ? ` (Gegenangebot / counter-offer ${eur(response.counterAmountEur)})` : ""}` : "—"}</Text>
      <Text style={styles.hash}>Foto SHA-256 / Photo SHA-256: {damage.afterSha256 ?? "—"}</Text>
      <Text style={styles.hash}>Ausschnitt SHA-256 / Crop SHA-256: {finding.cropSha256 ?? "—"}</Text>
    </View>
  );
}

export function HandoverReportDoc({ data, role }: { data: ReportPayload; role: string }) {
  const { apartment } = data;
  const damages = data.damages ?? [];
  const timeline = data.timeline ?? [];
  const evidencePhotos = data.moveOutEntries.flatMap((e) => {
    const stamps = stampsForPhotos(e.photoMeta, e.submittedBy, apartment.tenantMoveOutSubmittedAt);
    return e.photoUrls.map((url) => ({ url, room: e.room, item: e.itemKey, by: e.submittedBy, sha: e.photoMeta[url]?.sha256 ?? null, uploadedAt: e.photoMeta[url]?.uploadedAt ?? null, stamp: stamps[url] ?? null }));
  });
  return (
    <Document title="Wohnungsübergabeprotokoll / Handover protocol">
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Wohnungsübergabeprotokoll / Handover protocol</Text>
        <Text>{apartment.label}</Text>
        <Text>{apartment.address ?? ""}</Text>
        <Text style={styles.muted}>Mieter / Tenant: {apartment.tenantLabel ?? "—"}</Text>
        <Text style={styles.muted}>Vermieter / Landlord: {apartment.landlordName ?? "—"}</Text>
        <Text style={styles.muted}>Rolle / Role: {role === "landlord" ? "Vermieter / Landlord" : "Mieter / Tenant"}</Text>
        <Text style={styles.muted}>Objekt / Property: {describeProperty(apartment)}</Text>
        <Text style={styles.muted}>Erstellt / Generated: {date(data.generatedAt)}</Text>

        <View wrap={false}>
          <Text style={styles.h2}>Beweiskette / Evidence timeline</Text>
          {timeline.map((event, i) => (
            <View key={`${event.label}-${i}`} style={{ marginBottom: 3 }}>
              <Text>{i + 1}. {event.label}: {event.at ? date(event.at) : "ausstehend / pending"}{event.detail ? ` · ${event.detail}` : ""}</Text>
              {event.hash && <Text style={styles.hash}>SHA-256: {event.hash}</Text>}
            </View>
          ))}
        </View>

        <Text style={styles.h2}>Bestätigte Schäden / Confirmed damages ({damages.length})</Text>
        {damages.length === 0 && <Text style={styles.muted}>Keine bestätigten neuen Schäden / No confirmed new damage.</Text>}
        {damages.map((damage, i) => <DamageBlock key={damage.finding.id} damage={damage} index={i} />)}

        <View wrap={false}>
          <Text style={styles.h2}>Zeitwert / Depreciated value</Text>
          <View style={styles.row}>
            <Text style={styles.cellWide}>Position / Item</Text>
            <Text style={styles.cell}>Forderung / Demand</Text>
            <Text style={styles.cell}>Alter / Age: Lebensdauer / Lifespan</Text>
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
          <Text style={{ marginTop: 6 }}>Kautionsabzug gesamt / Total deposit deduction: {rangeEur(data.deductionTotal ?? [0, 0])} (fairer Höchstbetrag / fair maximum {eur((data.deductionTotal ?? [0, 0])[1])})</Text>
          {data.depositEur != null
            ? <Text>Kaution / Deposit: {eur(data.depositEur)} · Rückzahlung / To return: {data.remainingDeposit ? rangeEur(data.remainingDeposit) : "—"}</Text>
            : <Text style={styles.muted}>Kaution nicht angegeben / Deposit not entered.</Text>}
        </View>

        <View wrap={false}>
          <Text style={styles.h2}>Quellen / Sources</Text>
          {(data.sources ?? []).length === 0 && <Text style={styles.muted}>Keine Tarif- oder Lebensdauerquellen verwendet / No rate or lifespan sources used.</Text>}
          {(data.sources ?? []).map((s) => (
            <View key={`${s.kind}-${s.label}`} style={{ marginBottom: 3 }}>
              <Text>{s.kind}: {s.label}</Text>
              <Text style={styles.muted}>{s.sourceName}{s.sourceDate ? ` · ${s.sourceDate}` : " · Datum nicht verifiziert / date not verified"}</Text>
              {s.sourceUrl ? <Link style={styles.link} src={s.sourceUrl}>{s.sourceUrl}</Link> : null}
            </View>
          ))}
        </View>

        <Text style={styles.h2}>Räume / Rooms</Text>
        {checklistFor(getRooms(apartment)).map((room) => (
          <View key={room.slug}>
            <Text style={styles.h3}>{room.title}</Text>
            {room.items.map((item) => {
              const before = find(data.moveInEntries, room.slug, item.key);
              const after = data.moveOutEntries.find((e) => e.room === room.slug && e.itemKey === item.key && e.photoUrls.length > 0);
              if (!before?.photoUrls.length && !after) return null;
              return (
                <View key={item.key} wrap={false}>
                  <Text style={styles.muted}>{item.label}</Text>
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
                  {after?.note && <Text style={styles.muted}>Notiz / Note: {after.note}</Text>}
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

        <View>
          <Text style={styles.h2}>Foto-Fingerabdrücke / Photo hashes (Move-Out)</Text>
          {evidencePhotos.length === 0 && <Text style={styles.muted}>—</Text>}
          {evidencePhotos.map((p, i) => (
            <View key={`${p.url}-${i}`} style={{ marginBottom: 3 }} wrap={false}>
              <Text>{p.room} / {p.item} · {p.by === "tenant" ? "Mieter / Tenant" : "Vermieter / Landlord"} · {date(p.uploadedAt)}</Text>
              {p.stamp && <Text style={styles.stamp}>{p.stamp}</Text>}
              <Text style={styles.hash}>SHA-256: {p.sha ?? "—"}</Text>
            </View>
          ))}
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
        <Footer />
      </Page>
    </Document>
  );
}
