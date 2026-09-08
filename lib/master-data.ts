import "server-only";
import { codesForAllSites, siteKeyOf } from "./accounting";
import { activeMasterOptions, listMasterData, type MasterOption } from "./store";

// What a requester may actually choose, assembled from two places.
//
// Sites and funding sources come from the FY27 workbook, which is the organisation's own record and stays
// read-only to us. Administrators layer on top of it: additions live in the store, and switching a
// workbook row off records its key in a suppression list rather than editing the source.
//
// Clubs and transaction types have no workbook behind them and are held entirely in the store.
//
// Everything here answers one question — is this value something a requester is allowed to send today —
// and both the dropdowns and the server-side validation ask it, so they cannot disagree.

export type ChoiceSet = {
  sites: { key: string; label: string; code: string }[];
  funding: string[];
  clubs: string[];
  transactionTypes: string[];
};

const label = (option: MasterOption) => option.label;

export async function activeChoices(): Promise<ChoiceSet> {
  const [rows, master, addedSites, addedFunding, clubs, transactionTypes] = await Promise.all([
    codesForAllSites(),
    listMasterData(),
    activeMasterOptions("sites"),
    activeMasterOptions("funding"),
    activeMasterOptions("clubs"),
    activeMasterOptions("transactionTypes"),
  ]);
  const suppressed = new Set(master.suppressed);

  const sites = new Map<string, { key: string; label: string; code: string }>();
  for (const row of rows) {
    if (suppressed.has(row.siteKey)) continue;
    if (!sites.has(row.siteKey)) sites.set(row.siteKey, { key: row.siteKey, label: row.siteName, code: row.siteCode });
  }
  for (const option of addedSites) {
    const key = siteKeyOf(option.code || "", option.label);
    if (!suppressed.has(key)) sites.set(key, { key, label: option.label, code: option.code || "" });
  }

  const funding = new Set<string>();
  for (const row of rows) if (row.fundingSource && !suppressed.has(row.fundingSource)) funding.add(row.fundingSource);
  for (const option of addedFunding) if (!suppressed.has(option.label)) funding.add(option.label);

  return {
    sites: [...sites.values()].sort((a, b) => a.label.localeCompare(b.label)),
    funding: [...funding].sort((a, b) => a.localeCompare(b)),
    clubs: clubs.map(label),
    transactionTypes: transactionTypes.map(label),
  };
}

/**
 * Checks a submitted PRF's coding against what is currently allowed.
 *
 * Only the fields a requester chooses are checked, and only when they carry a value: a draft is allowed to
 * be half-filled, and the completeness rules live at submission. What this refuses is a value that is not
 * on the list — a hand-typed site, a funding source that closed, a club nobody configured.
 */
export async function assertActiveCoding(input: {
  school?: string;
  siteCode?: string;
  fundingCode?: string;
  clubs?: string[];
  paymentType?: string;
}): Promise<void> {
  const choices = await activeChoices();
  const problems: string[] = [];

  if (input.school) {
    const match = choices.sites.find(
      site => site.label.toLowerCase() === input.school!.toLowerCase() && (!input.siteCode || site.code === input.siteCode),
    );
    if (!match) problems.push(`"${input.school}" is not an active site`);
  }
  if (input.fundingCode && !choices.funding.some(source => source.toLowerCase() === input.fundingCode!.toLowerCase())) {
    problems.push(`"${input.fundingCode}" is not an active funding source`);
  }
  for (const club of input.clubs || []) {
    if (club && !choices.clubs.some(entry => entry.toLowerCase() === club.toLowerCase())) {
      problems.push(`"${club}" is not an active club`);
    }
  }
  // The three legacy keys are accepted so a PRF written before transaction types were administered can
  // still be opened and saved; anything else has to be on the current list.
  const legacy = ["divvy", "systems", "direct"];
  if (
    input.paymentType &&
    !legacy.includes(input.paymentType.toLowerCase()) &&
    !choices.transactionTypes.some(entry => entry.toLowerCase() === input.paymentType!.toLowerCase())
  ) {
    problems.push(`"${input.paymentType}" is not an active transaction type`);
  }

  if (problems.length) {
    const { FieldError } = await import("./sanitize");
    throw new FieldError("Coding", `${problems.join("; ")}. Choose from the list.`);
  }
}
