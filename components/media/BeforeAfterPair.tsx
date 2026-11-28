interface BoxedFinding {
  id: string;
  category: string;
  box: [number, number, number, number];
}

export function BeforeAfterPair({ beforeUrl, afterUrl, label, findings = [], activeFindingId, onSelectFinding }: {
  beforeUrl: string | null;
  afterUrl: string | null;
  label: string;
  findings?: BoxedFinding[];
  activeFindingId?: string | null;
  onSelectFinding?: (id: string) => void;
}) {
  return (
    <div className="pair">
      <figure>
        {beforeUrl ? <img src={beforeUrl} alt={`${label} at Move-In`} /> : <div className="pair-empty">No Move-In photo</div>}
        <figcaption>Move-In</figcaption>
      </figure>
      <figure>
        {afterUrl ? (
          <div className="pair-image">
            <img src={afterUrl} alt={`${label} at Move-Out`} />
            {findings.map((finding) => {
              const [ymin, xmin, ymax, xmax] = finding.box;
              return <button key={finding.id} type="button" className={`finding-box${activeFindingId === finding.id ? " is-active" : ""}`}
                aria-label={`Highlight ${finding.category}`} onClick={() => onSelectFinding?.(finding.id)}
                style={{ top: `${ymin / 10}%`, left: `${xmin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` }}>{finding.category}</button>;
            })}
          </div>
        ) : <div className="pair-empty">Take the Move-Out photo</div>}
        <figcaption>Move-Out</figcaption>
      </figure>
    </div>
  );
}
