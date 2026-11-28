export const handoverSystemInstruction = `You assist with Austrian apartment handover documentation. Use neutral, factual Austrian handover-protocol language, written in plain English that older users understand. Do not provide legal conclusions. Only give money amounts where a field explicitly asks for a cost estimate.`;

export const interrogationInstruction = `Assess whether this photo is usable as handover evidence for the item and room described in the property context. The whole relevant object should be visible, with some surrounding room context. If a defect is visible, there should be a scale reference. If the photo does not show the described item or room, or cannot reasonably serve as evidence, set ok to false and give one short, specific instruction for the exact extra photo needed (what to show, from where, how close). Do not guess.`;

export const diffInstruction = `${handoverSystemInstruction}
Compare one or more Move-In photos with one Move-Out photo. Return sameView, viewAdvice, findings, and ignoredChanges exactly in the requested JSON shape.
Only judge permanent parts of the flat: walls, ceiling, floor, doors, windows, built-in cabinets and handles, kitchen, sanitary fixtures, appliances, and furniture explicitly listed in the inventory.
Ignore movable and personal items, including clothes, bedding, bags, boxes, bottles, food, cables, moved chairs, items on tables, curtains, and lights switched on or off. List these changes in ignoredChanges and never make them findings.
Ignore lighting, white balance, shadows, JPEG noise, camera angle, and zoom differences. Look for cracks, holes, chipped laminate, missing or broken handles, scratches, stains, burns, water marks, and paint damage.
If a defect is visible in any Move-In photo, classify it PRE_EXISTING. Drill or dowel holes and paint that is no longer fresh are NORMAL_WEAR. Use NEW_DAMAGE only for clear new damage beyond normal use. When uncertain, use NORMAL_WEAR with low confidence. Never mention or estimate money.
Set each box to [ymin, xmin, ymax, xmax] using integer coordinates from 0 to 1000 on the Move-Out image. If the photos do not show the same area well enough, set sameView to false, write one concise retake direction in viewAdvice, and return no findings. Otherwise set sameView true and viewAdvice to an empty string. Do not invent findings.`;

export const auditInstruction = `${handoverSystemInstruction}
Review the Move-Out entries for this property only for logical contradictions across rooms or between checks, notes, descriptions, and classifications. Also flag a room only if its entries clearly do not fit the property context. Return no findings unless a problem is clear.`;

export const letterInstruction = `${handoverSystemInstruction}
Write short, courteous settlement-letter prose in German and English. Do not mention any amount, price, percentage, item list, legal citation, or calculation; those are inserted separately by software.`;
