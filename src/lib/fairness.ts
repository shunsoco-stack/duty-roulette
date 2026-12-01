import { addDays } from "./dates";
import { absenceOn } from "./absence";
import type { Candidate, Duty, State } from "./types";

type Eligibility = Pick<Candidate, "member" | "reasons">;

function baseCandidates(
  state: State,
  duty: Duty,
  date: string,
  assignedIds: readonly string[] = [],
) {
  const records = state.history
    .filter((h) => h.dutyId === duty.id && h.date < date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const recent = new Set(records.slice(0, duty.avoid).flatMap((h) => h.memberIds));
  const rows = state.members
    .filter((member) => !assignedIds.includes(member.id))
    .map((member) => {
      const reasons: string[] = [];
      if (!member.active) reasons.push("休止");
      if (member.since > date) reasons.push("参加前");
      if (duty.memberIds.length && !duty.memberIds.includes(member.id)) reasons.push("対象外");
      const absence = absenceOn(state.absences, member.id, date);
      if (absence) reasons.push(`不在：${absence.reason}`);
      if (recent.has(member.id)) reasons.push("直近担当");
      return { member, reasons };
    });
  return { records, rows };
}

function excludeOverlap(
  state: State,
  duty: Duty,
  date: string,
  rows: Eligibility[],
  slots: number,
) {
  if (!state.noOverlap) return false;
  const used = new Set(
    state.history
      .filter((h) => h.date === date && h.dutyId !== duty.id)
      .flatMap((h) => h.memberIds),
  );
  const available = rows.filter((row) => !row.reasons.length);
  const fresh = available.filter((row) => !used.has(row.member.id));
  const overlapRelaxed = fresh.length < slots && available.length > fresh.length;
  if (!overlapRelaxed) {
    for (const row of rows) {
      if (used.has(row.member.id)) row.reasons.push("今日ほかの当番あり");
    }
  }
  return overlapRelaxed;
}

export function replacementCandidates(
  state: State,
  duty: Duty,
  date: string,
  assignedIds: readonly string[],
) {
  const { rows } = baseCandidates(state, duty, date, assignedIds);
  const overlapRelaxed = excludeOverlap(state, duty, date, rows, 1);
  const members = rows.filter((row) => !row.reasons.length).map((row) => row.member);
  return { members, overlapRelaxed };
}

export function candidates(state: State, duty: Duty, date: string) {
  const { records, rows: baseRows } = baseCandidates(state, duty, date);
  const overlapRelaxed = excludeOverlap(state, duty, date, baseRows, duty.count);
  const rows: Candidate[] = baseRows.map(({ member, reasons }) => {
    const count = records.filter(
      (h) =>
        h.date >= member.since &&
        h.date >= addDays(date, 1 - state.period) &&
        h.memberIds.includes(member.id),
    ).length;
    return { member, count, weight: 0, probability: 0, reasons };
  });
  const eligible = rows.filter((r) => !r.reasons.length);
  const min = Math.min(...eligible.map((r) => r.count));
  eligible.forEach((r) => {
    r.weight = 1 / (1 + r.count - min);
  });
  const total = eligible.reduce((sum, r) => sum + r.weight, 0);
  // Marginal inclusion probability for weighted sampling without replacement (up to two).
  eligible.forEach((r) => {
    let probability = r.weight / total;
    if (duty.count === 2 && eligible.length >= 2) {
      probability += eligible
        .filter((other) => other !== r)
        .reduce(
          (sum, other) => sum + ((other.weight / total) * r.weight) / (total - other.weight),
          0,
        );
    }
    r.probability = eligible.length < duty.count ? 0 : probability * 100;
  });
  return { rows, overlapRelaxed, enough: eligible.length >= duty.count };
}
