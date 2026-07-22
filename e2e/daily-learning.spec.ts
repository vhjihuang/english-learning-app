import { expect, test } from "@playwright/test";

test("completes a daily scenario and restores it after refresh", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "安排适合你的第一天。" })).toBeVisible();

  await page.getByRole("button", { name: "保存并开始" }).click();
  await expect(page).toHaveURL(/scenario=dining/);
  await expect(page.getByRole("heading", { name: "餐饮" })).toBeVisible();
  await expect(page.getByText("已完成 0 / 4 项。")).toBeVisible();

  await page.reload();
  await expect(page.getByText("已完成 0 / 4 项。")).toBeVisible();
  await page.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("heading", { name: "先听懂对话的节奏" })).toBeVisible();
  await page.getByRole("button", { name: "开始练习" }).click();

  for (let exercise = 1; exercise <= 5; exercise += 1) {
    const fill = page.getByLabel("填写缺少的英文单词");
    const output = page.getByRole("button", { name: /我已朗读|我已尝试回答/ });

    if (await fill.isVisible()) {
      await fill.fill("answer");
      await page.getByRole("button", { name: "检查答案" }).click();
    } else if (await output.isVisible()) {
      await output.click();
    } else {
      await page.locator(".choice-button:not([disabled])").first().click();
      await page.getByRole("button", { name: "检查答案" }).click();
    }

    await page.getByRole("button", {
      name: exercise === 5 ? "完成学习" : "下一项",
    }).click();
    if (exercise < 5) {
      await expect(page.getByText(`练习 ${exercise + 1} / 5`, { exact: true })).toBeVisible();
    }
  }

  await expect(page.getByRole("heading", {
    name: "你完成了“餐饮”场景的基础表达。",
  })).toBeVisible();

  await page.reload();
  await expect(page.getByText("今日任务已完成")).toBeVisible();
  await expect(page.getByText("已完成 4 / 4 项。")).toBeVisible();

  await page.goto("/?view=progress");
  await expect(page.getByText("完成 1 / 12")).toBeVisible();
});
