export function BeforeAfterPair({ beforeUrl, afterUrl, label }: { beforeUrl: string | null; afterUrl: string | null; label: string }) {
  return (
    <div className="pair">
      <figure>
        {beforeUrl ? <img src={beforeUrl} alt={`${label} at Move-In`} /> : <div className="pair-empty">No Move-In photo</div>}
        <figcaption>Move-In</figcaption>
      </figure>
      <figure>
        {afterUrl ? <img src={afterUrl} alt={`${label} at Move-Out`} /> : <div className="pair-empty">Take the Move-Out photo</div>}
        <figcaption>Move-Out</figcaption>
      </figure>
    </div>
  );
}
