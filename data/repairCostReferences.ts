export interface RepairCostReference {
  key: string;
  label: string;
  amountEur: number;
  unit: string;
  sourceName: string;
  sourceUrl: string;
  retrievedOn: string;
}

/** Only add rows with a verifiable public source, link and retrieval date. Empty on purpose until sourced. */
export const repairCostReferences: RepairCostReference[] = [];
