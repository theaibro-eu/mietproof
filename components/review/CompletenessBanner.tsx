import type { CompletenessIssue } from "@/types/mietproof";

export function CompletenessBanner({ issues }: { issues: CompletenessIssue[] }) {
  if (issues.length === 0) {
    return <div className="notice notice-success"><strong>Ready to sign</strong><p>All required records are complete.</p></div>;
  }

  return (
    <div className="notice notice-warning">
      <strong>Resolve first</strong>
      <ul className="issue-list">
        {issues.map((issue, index) => (
          <li key={`${issue.room}-${issue.itemKey}-${index}`}><a href={issue.fixHref}>{issue.message}</a></li>
        ))}
      </ul>
    </div>
  );
}