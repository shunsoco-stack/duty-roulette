import { expect, test, type Page } from "@playwright/test";
import { STORAGE_KEY } from "../src/lib/storage";
import type { Assignment, State } from "../src/lib/types";

const date = "2026-11-20";
const spinPath = "/spin/shopping";

function fixture(count: 1 | 2): State {
  return {
    version: 1,
    team: "テストチーム",
    meeting: "09:30",
    businessDays: [5],
    holidays: [],
    period: 60,
    noOverlap: true,
    sound: false,
    members: [
      { id: "m0", name: "メンバーA", color: "#438b80", active: true, since: date },
      { id: "m1", name: "メンバーB", color: "#587fa4", active: true, since: date },
      { id: "m2", name: "メンバーC", color: "#b77d53", active: true, since: date },
      { id: "m3", name: "メンバーD", color: "#8880b2", active: true, since: date },
    ],
    duties: [
      { id: "shopping", name: "買い出し", icon: "🛒", count, weekdays: [5], memberIds: [], avoid: 0 },
      { id: "notes", name: "議事メモ", icon: "📝", count: 1, weekdays: [5], memberIds: [], avoid: 0 },
    ],
    absences: [],
    history: [],
    audit: [],
  };
}

function assignment(dutyId: string, memberIds: string[]): Assignment {
  return { id: dutyId, dutyId, memberIds, date, time: "08:00", method: "roulette", note: "" };
}

async function openSpin(page: Page, state: State) {
  await page.clock.setFixedTime(new Date(`${date}T09:00:00+09:00`));
  await page.addInitScript(
    ({ key, initialState }) => {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify(initialState));
      }
    },
    { key: STORAGE_KEY, initialState: state },
  );
  await page.goto(spinPath);
}

test("offers the only eligible replacement with another duty", async ({ page }, testInfo) => {
  const state = fixture(1);
  state.duties[0].memberIds = ["m0", "m2"];
  state.history = [assignment("shopping", ["m0"]), assignment("notes", ["m2"])];
  await openSpin(page, state);

  const replacement = page.getByLabel("交代先");
  await expect(replacement.locator("option")).toHaveText(["選択してください", "メンバーC"]);
  await replacement.selectOption("m2");
  await page.getByLabel("交代の理由").fill("別の作業を担当するため");
  await page.getByRole("button", { name: "交代を記録する" }).click();

  const winner = page.locator(".spin-result .winner");
  await expect(winner).toContainText("メンバーC");
  await winner.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("only-replacement-390.png") });
});

test("offers the free replacement for a two-person duty", async ({ page }, testInfo) => {
  const state = fixture(2);
  state.history = [assignment("shopping", ["m0", "m1"]), assignment("notes", ["m2"])];
  state.absences = ["m0", "m1"].map((memberId) => ({
    id: `absence-${memberId}`,
    memberId,
    start: date,
    end: date,
    reason: "外出",
  }));
  await openSpin(page, state);

  const replacement = page.getByLabel("交代先");
  await expect(replacement.locator("option")).toHaveText(["選択してください", "メンバーD"]);
  await replacement.selectOption("m3");
  await page.getByLabel("交代の理由").fill("外出のため");
  await page.getByRole("button", { name: "交代を記録する" }).click();

  const result = page.locator(".spin-result");
  await expect(result.locator(".winner strong")).toHaveText(["メンバーD", "メンバーB"]);
  await result.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("free-replacement-390.png") });
});

test("a fresh draw preserves an abandoned redraw in the audit", async ({ page }, testInfo) => {
  const reason = "来客対応のため";
  await page.addInitScript(() => {
    Object.defineProperty(crypto, "getRandomValues", {
      value: (array: Uint32Array) => array.fill(0),
    });
  });
  await openSpin(page, fixture(1));

  const spin = page.getByRole("button", { name: "↻ ルーレットを回す" });
  const confirm = page.getByRole("button", { name: "この担当で確定する" });
  const winner = page.locator(".spin-result .winner");
  await spin.click();
  await expect(winner).toContainText("メンバーA");
  await page.getByLabel("回し直す理由").fill(reason);
  await page.getByRole("button", { name: "理由を記録して回し直す" }).click();
  await expect(confirm).toBeVisible();
  await expect(winner).toContainText("メンバーA");

  await page.reload();
  await expect(confirm).toHaveCount(0);
  await spin.click();
  await expect(winner).toContainText("メンバーA");
  await confirm.click();
  await expect(page.getByText("✓ 確定済み")).toBeVisible();
  await winner.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("fresh-confirmation-390.png") });

  await page
    .getByRole("navigation", { name: "モバイルナビゲーション" })
    .getByRole("link", { name: /履歴と集計/ })
    .click();
  const record = page.locator(".history-list article");
  await expect(record).toHaveCount(1);
  await expect(record.getByText("ルーレット", { exact: true })).toBeVisible();
  await expect(record).not.toContainText(reason);
  await page.getByText("回し直し・交代の記録（仮の結果も含む）").click();
  await expect(page.locator(".audit-panel").getByText(reason)).toBeVisible();
});
