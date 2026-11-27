export function WizardProgress({ roomNumber, roomCount, roomTitle }: {
  roomNumber: number;
  roomCount: number;
  roomTitle: string;
}) {
  const progress = Math.round((roomNumber / roomCount) * 100);
  return (
    <div className="wizard-progress" aria-label={`Room ${roomNumber} of ${roomCount}`}>
      <div className="progress-copy">
        <span>Room {roomNumber} of {roomCount}</span>
        <span>{roomTitle}</span>
      </div>
      <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}