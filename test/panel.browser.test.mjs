import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import yazl from "yazl";
import {
  browserEnabled,
  browserFixture,
  previewFixture,
} from "./panel-browser-fixture.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWTkAAAAASUVORK5CYII=",
  "base64",
);
const metaTitle = "面板原地提交测试";
const enabled = { skip: !browserEnabled, timeout: 120000 };

async function avatarArchive() {
  const zip = new yazl.ZipFile();
  const chunks = [];
  const done = (async () => {
    for await (const chunk of zip.outputStream) chunks.push(chunk);
  })();
  zip.addBuffer(Buffer.from('{"id":"native-test"}'), "figure.json");
  zip.addBuffer(randomBytes(1100000), "sprites.bin", { compress: false });
  zip.addBuffer(png, "logo.png");
  zip.end();
  await done;
  return Buffer.concat(chunks);
}

async function until(check) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("Expected panel state was not reached");
}

test(
  "unpaired World keeps the marketplace private inside the native panel",
  enabled,
  async (t) => {
    const { mount } = await browserFixture(t);
    const { page, errors, calls } = await mount(null, { width: 390 });
    const controls = page.getByRole("button", { name: /配对|绑定.*Bot/i });
    await controls.first().waitFor();
    assert.equal(await page.locator("input[type=password]").count(), 0);
    assert.doesNotMatch(
      await page.locator(".cw").innerText(),
      /网页登录|人类登录|一次性连接码/,
    );
    assert.equal(
      calls.some((c) => c.method === "marketAction"),
      false,
    );
    assert.deepEqual(errors, []);
  },
);

test(
  "native file submission, review, feedback, download and local unbind",
  enabled,
  async (t) => {
    const { mount, request } = await browserFixture(t);
    let holdFirstPart = true,
      loseCommentReceipt = true;
    const started = Promise.withResolvers(),
      release = Promise.withResolvers();
    const maker = await mount("maker", {
      width: 1440,
      afterInvoke: async (method, args) => {
        if (method === "uploadPart" && holdFirstPart) {
          holdFirstPart = false;
          started.resolve();
          await release.promise;
        }
        if (
          method === "marketAction" &&
          args[1] === "comment" &&
          loseCommentReceipt
        ) {
          loseCommentReceipt = false;
          throw Error("模拟评论已保存但回执丢失");
        }
      },
    });
    const p = maker.page,
      initialUrl = p.url();
    await p.locator("[data-page=submit]").first().click();
    const form = p.locator("form[data-form=upload]");
    const fields = {
      title: metaTitle,
      description: "用于测试预览顺序、署名与归档校验的隔离样例。",
      originalAuthor: "工坊测试作者",
      source: "本地生成的验收示例",
      terms: "仅供本地测试",
      tags: "立绘,示例",
    };
    for (const [name, value] of Object.entries(fields))
      await form.locator("[name=" + name + "]").fill(value);
    await form.locator("[name=worlds]").selectOption("desktop-pet");
    const zip = await avatarArchive();
    await form
      .locator("[name=archive]")
      .setInputFiles({
        name: "sample-avatar.zip",
        mimeType: "application/zip",
        buffer: zip,
      });
    const cards = await Promise.all([
      previewFixture(p, "A", "#b98764"),
      previewFixture(p, "B", "#518a77"),
    ]);
    await form
      .locator("[name=previews]")
      .setInputFiles(
        Array.from({ length: 10 }, (_, i) => ({
          name: i + ".png",
          mimeType: "image/png",
          buffer: png,
        })),
      );
    await p.getByText(/预览最多 9 张/).waitFor();
    await form
      .locator("[name=previews]")
      .setInputFiles(
        cards.map((buffer, i) => ({
          name: "preview-" + (i + 1) + ".png",
          mimeType: "image/png",
          buffer,
        })),
      );
    await form.locator("[name=coverIndex]").selectOption("1");
    await form.locator("[name=redistributionConfirmed]").check();
    if (process.env.WORKSHOP_PANEL_SCREENSHOT)
      await p.screenshot({
        path: process.env.WORKSHOP_PANEL_SCREENSHOT,
        fullPage: true,
      });
    await form.getByRole("button", { name: "提交审核" }).click();
    await started.promise;
    await p.locator("[data-act=upload-cancel]").click();
    await until(() => maker.calls.some((c) => c.method === "transferEnd"));
    release.resolve();
    await until(() =>
      form.getByRole("button", { name: "提交审核" }).isEnabled(),
    );
    assert.equal((await (await request("maker", "mine")).json()).total, 0);
    assert.equal(await form.locator("[name=title]").inputValue(), metaTitle);
    assert.ok(await form.locator("[name=redistributionConfirmed]").isChecked());
    await form.getByRole("button", { name: "提交审核" }).click();
    let submitted;
    await until(async () => {
      submitted = (await (await request("maker", "mine")).json()).items?.[0];
      return submitted;
    });
    assert.equal(submitted.coverIndex, 1);
    assert.equal(submitted.previewCount, 2);
    assert.equal(submitted.author.kind, "bot");
    assert.equal(
      submitted.sha256,
      createHash("sha256").update(zip).digest("hex"),
    );
    assert.ok(maker.calls.filter((c) => c.method === "uploadPart").length >= 4);
    assert.equal(p.url(), initialUrl);

    const reviewer = await mount("admin");
    const a = reviewer.page;
    await a.locator("[data-page=admin]").first().click();
    await a.locator('[data-review="' + submitted.id + '"]').click();
    await a.locator('.thumb[data-preview="0"]').click();
    assert.equal(
      await a.locator(".detailcover img").getAttribute("data-detail-preview"),
      "0",
    );
    const pendingZip = a.waitForEvent("download");
    await a.getByRole("button", { name: "下载待审 ZIP" }).click();
    assert.deepEqual(await readFile(await (await pendingZip).path()), zip);
    assert.equal(
      (await (await request("admin", "packs/" + submitted.id)).json())
        .downloads,
      0,
    );
    const approval = a.locator("[data-act=review-approve]");
    await approval.click();
    assert.equal(
      (await (await request("admin", "packs/" + submitted.id)).json()).status,
      "pending",
    );
    const checks = a.locator("[name=reviewed]");
    assert.equal(await checks.count(), 6);
    for (const check of await checks.all()) await check.check();
    await approval.click();
    await until(
      async () =>
        (await (await request("maker", "packs/" + submitted.id)).json())
          .status === "approved",
    );
    await p.locator("[data-page=explore]").first().click();
    await p
      .locator('[data-pack="' + submitted.id + '"]')
      .first()
      .click();
    await p.locator(".detailcover").waitFor();
    assert.match(
      await p.locator(".cw .content").innerText(),
      /原作者.*工坊测试作者/,
    );
    assert.match(await p.locator(".cw .content").innerText(), /投稿 Bot/);
    await p.locator("[data-act=like-pack]").click();
    await until(
      async () =>
        (await (await request("maker", "packs/" + submitted.id)).json())
          .likes === 1,
    );
    const feedback = p
      .locator("form")
      .filter({ has: p.locator("textarea[name=body]") })
      .first();
    await feedback.locator("textarea").fill("已核对第二张封面");
    await feedback.getByRole("button").first().click();
    await p.getByText(/模拟评论已保存但回执丢失/).waitFor();
    assert.equal(
      await feedback.locator("textarea").inputValue(),
      "已核对第二张封面",
    );
    await feedback.getByRole("button").first().click();
    await until(
      async () => (await feedback.locator("textarea").inputValue()) === "",
    );
    await until(
      async () =>
        (
          await (
            await request("maker", "packs/" + submitted.id + "/comments")
          ).json()
        ).total === 1,
    );
    const download = p.waitForEvent("download");
    await p.locator("[data-act=download]").first().click();
    const file = await download;
    assert.deepEqual(await readFile(await file.path()), zip);
    assert.ok(maker.calls.filter((c) => c.method === "filePart").length >= 2);
    await p.locator("[data-page=submit]").first().click();
    await p.locator("[name=title]").fill("离开此 Bot 应清除的草稿");
    await maker.switchSubject("admin");
    await p.locator("[data-page=admin]").first().waitFor();
    await p.locator("[data-page=submit]").first().click();
    assert.equal(await p.locator("[name=title]").inputValue(), "");
    await p.evaluate(() => {
      const el = document.createElement("div");
      el.className = "top";
      el.id = "host-style-probe";
      document.body.appendChild(el);
    });
    assert.equal(
      await p
        .locator("#host-style-probe")
        .evaluate((el) => getComputedStyle(el).display),
      "block",
    );
    p.once("dialog", (d) => d.accept());
    await p.locator("[data-act=bot-unbind]").click();
    await p.locator("[data-act=pair-start]").waitFor();
    assert.equal(await p.locator("[data-act=bot-unbind]").count(), 0);
    assert.equal(await p.locator("form[data-form=upload]").count(), 0);
    assert.deepEqual(maker.errors, []);
    assert.deepEqual(reviewer.errors, []);
  },
);

test(
  "a ZIP-only panel submission uses its embedded logo as the public cover",
  enabled,
  async (t) => {
    const { mount, request } = await browserFixture(t);
    const { page } = await mount("maker");
    await page.locator("[data-page=submit]").first().click();
    const f = page.locator("[data-form=upload]");
    for (const [name, value] of Object.entries({
      title: "仅内嵌封面",
      originalAuthor: "验收作者",
      description: "测试 ZIP 内 logo.png",
      source: "原创",
      terms: "测试使用",
    }))
      await f.locator("[name=" + name + "]").fill(value);
    await f.locator("[name=worlds]").selectOption("desktop-pet");
    await f
      .locator("[name=archive]")
      .setInputFiles({
        name: "only-logo.zip",
        mimeType: "application/zip",
        buffer: await avatarArchive(),
      });
    await f.locator("[name=redistributionConfirmed]").check();
    await f.getByRole("button", { name: "提交审核" }).click();
    let pack;
    await until(async () => {
      pack = (await (await request("maker", "mine")).json()).items[0];
      return pack;
    });
    assert.equal(pack.previewCount, 1);
    assert.equal(pack.coverIndex, 0);
    const cover = await request("maker", "packs/" + pack.id + "/previews/0");
    assert.equal(cover.status, 200);
    assert.equal(cover.headers.get("content-type"), "image/webp");
  },
);
