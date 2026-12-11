import { test, expect } from "@playwright/test";
import { formalQuestions } from "../../server/bank";

test("桌面与手机双玩家：完整对局、杯数换算、刷新恢复", async ({ browser }) => {
  const desktop = await browser.newContext({
    viewport: { width: 1366, height: 1000 },
  });
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const host = await desktop.newPage(),
    guest = await mobile.newPage();
  const errors: string[] = [];
  for (const page of [host, guest])
    page.on("pageerror", (e) => errors.push(e.message));
  try {
    await host.goto("/");
    await expect(
      host.getByRole("button", { name: "创建我的房间" }),
    ).toBeEnabled();
    await expect(host.getByLabel("使用题库")).toHaveValue("formal");
    await host.screenshot({
      path: ".test-artifacts/home-desktop.png",
      fullPage: true,
    });
    await host.getByLabel("怎么称呼你？").fill("阿青");
    await host.getByLabel("房间人数").selectOption("2");
    await host.getByLabel("游戏轮数").selectOption("1");
    await host.getByLabel("几口一杯").selectOption("2");
    await host.getByRole("button", { name: "创建我的房间" }).click();
    await expect(
      host.getByRole("heading", { name: "等待朋友入座" }),
    ).toBeVisible();
    const code = await host.locator(".room-code strong").innerText();
    await guest.goto(`/?room=${code}`);
    await expect(
      guest.getByRole("button", { name: "加入朋友的房间" }),
    ).toBeEnabled();
    expect(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await guest.screenshot({
      path: ".test-artifacts/home-mobile.png",
      fullPage: true,
    });
    await guest.getByLabel("怎么称呼你？").fill("小白");
    await guest.getByRole("button", { name: "加入朋友的房间" }).click();
    await expect(
      host.getByRole("button", { name: "人齐了，开始游戏" }),
    ).toBeEnabled();
    await host.getByRole("button", { name: "人齐了，开始游戏" }).click();
    for (let turn = 0; turn < 2; turn++) {
      await expect(host.locator(".category-card").first()).toBeVisible();
      await expect(host.locator(".category-card")).toHaveCount(4);
      const hostTurn =
        (await host.getByRole("heading", { name: "轮到你上场。" }).count()) > 0;
      const answerer = hostTurn ? host : guest;
      const voter = hostTurn ? guest : host;
      await expect(answerer.locator(".category-card:enabled")).toHaveCount(4);
      await expect(voter.locator(".category-card:enabled")).toHaveCount(0);
      await answerer.locator(".category-card").first().click();
      await expect(voter.getByRole("button", { name: /押答对/ })).toBeEnabled();
      await voter.getByRole("button", { name: /押答对/ }).click();
      await expect(answerer.locator(".question-title")).toBeVisible();
      const text = await answerer.locator(".question-title").innerText();
      const q = formalQuestions.find((q) => q.question === text)!;
      const key =
        turn === 0
          ? ["A", "B", "C", "D"].find((k) => k !== q.answer)!
          : q.answer;
      await answerer.locator(".answer-option").nth("ABCD".indexOf(key)).click();
      await answerer.getByRole("button", { name: "确定答案" }).click();
      await expect(host.locator(".result-banner")).toBeVisible();
      await expect(guest.locator(".result-banner")).toBeVisible();
      if (turn === 0) {
        await expect(host.locator(".settlement-number b").first()).toHaveText(
          "2 口",
        );
        await expect(
          host.locator(".settlement-number small").first(),
        ).toHaveText("1 杯");
        await guest.reload();
        await expect(guest.locator(".result-banner")).toBeVisible();
        await expect(guest.locator(".room-code strong")).toHaveText(code);
        await guest.screenshot({
          path: ".test-artifacts/result-mobile.png",
          fullPage: true,
        });
      } else {
        await expect(host.locator(".settlement-number b")).toHaveText([
          "0 口",
          "0 口",
        ]);
      }
      expect(
        await guest.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await host
        .getByRole("button", {
          name: turn === 0 ? "下一位，接着来" : "查看本局成绩",
        })
        .click();
    }
    await expect(host.getByRole("heading", { name: "本局成绩" })).toBeVisible();
    await expect(guest.locator(".leader-row")).toHaveCount(2);
    await host.getByRole("button", { name: /再来一局/ }).click();
    await expect(
      guest.getByRole("heading", { name: "等待朋友入座" }),
    ).toBeVisible();
    await host.getByRole("button", { name: "移除 小白" }).click();
    await expect(
      guest.getByRole("button", { name: "加入朋友的房间" }),
    ).toBeVisible();
    await expect(
      guest.getByRole("button", { name: "加入朋友的房间" }),
    ).toBeEnabled();
    expect(errors).toEqual([]);
  } finally {
    await desktop.close();
    await mobile.close();
  }
});
