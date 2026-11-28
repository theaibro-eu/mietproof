interface BoxedFinding {
  id: string;
  label: string;
  box: [number, number, number, number];
  sourcePhotoUrl?: string | null;
  rejected?: boolean;
}

export function BeforeAfterPair({ beforeUrl, afterUrl, label, beforeDate, afterDate, findings = [], activeFindingId, onSelectFinding }: {
  beforeUrl: string | null;
  afterUrl: string | null;
  label: string;
  beforeDate?: string | null;
  afterDate?: string | null;
  findings?: BoxedFinding[];
  activeFindingId?: string | null;
  onSelectFinding?: (id: string) => void;
}) {
  const active = findings.find((f) => f.id === activeFindingId);
  const shownAfter = active?.sourcePhotoUrl ?? afterUrl;
  const numbered = findings.map((f, i) => ({ ...f, n: i + 1 })).filter((f) => !f.rejected && (f.sourcePhotoUrl ?? afterUrl) === shownAfter);
  const fmt = (iso?: string | null) => (iso ? ` · ${new Date(iso).toLocaleDateString("de-AT")}` : "");
  return (
    <div className="pair">
      <figure>
        {beforeUrl ? <img src={beforeUrl} alt={`${label} at Move-In`} /> : <div className="pair-empty">No Move-In photo</div>}
        <figcaption>Move-In{fmt(beforeDate)}</figcaption>
      </figure>
      <figure>
        {shownAfter ? (
          <div className="pair-image">
            <img src={shownAfter} alt={`${label} at Move-Out`} />
            {numbered.map((finding) => {
              const [ymin, xmin, ymax, xmax] = finding.box;
              return <button key={finding.id} type="button" className={`finding-box${activeFindingId === finding.id ? " is-active" : ""}`}
                aria-label={`Damage ${finding.n}: ${finding.label}`} onClick={() => onSelectFinding?.(finding.id)}
                style={{ top: `${ymin / 10}%`, left: `${xmin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` }}>
                <span className="finding-marker">{finding.n}</span>
              </button>;
            })}
          </div>
        ) : <div className="pair-empty">Take the Move-Out photo</div>}
        <figcaption>Move-Out{fmt(afterDate)}</figcaption>
      </figure>
    </div>
  );
}
