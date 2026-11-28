import { hasPhoto } from "@/lib/engine/propertyLayout";
import type {
  AuditFinding,
  ChecklistRoom,
  CompletenessIssue,
  Entry,
  MetersKeys,
  Phase,
} from "@/types/mietproof";

export function checkCompleteness(
  phase: Phase,
  checklist: ChecklistRoom[],
  entries: Entry[],
  metersKeys: MetersKeys | null,
  apartmentId = entries[0]?.apartmentId ?? "",
): CompletenessIssue[] {
  const issues: CompletenessIssue[] = [];
  const entryMap = new Map(entries.map((entry) => [`${entry.room}/${entry.itemKey}`, entry]));

  for (const room of checklist) {
    for (const item of room.items.filter((item) => item.key === "overview")) {
      const entry = entryMap.get(`${room.slug}/${item.key}`);
      if ((item.kind === "photo" || item.kind === "photo+check") && !hasPhoto(entry)) {
        issues.push(makeIssue(apartmentId, phase, room.slug, item.key, `${room.title}: add a photo of ${item.label.toLowerCase()}.`));
      }
      if ((item.kind === "check" || item.kind === "photo+check") && entry?.checkOk == null) {
        issues.push(makeIssue(apartmentId, phase, room.slug, item.key, `${room.title}: answer the check for ${item.label.toLowerCase()}.`));
      }
    }
  }

  if (metersKeys?.keysConfirmed !== true) {
    issues.push(makeIssue(apartmentId, phase, "meters-keys", "keys", "Confirm the number of keys."));
  }

  return issues;
}

function makeIssue(
  apartmentId: string,
  phase: Phase,
  room: string,
  itemKey: string,
  message: string,
): CompletenessIssue {
  return {
    room,
    itemKey,
    message,
    fixHref: `/apartment/${apartmentId}/${phase}/${room}#${itemKey}`,
  };
}