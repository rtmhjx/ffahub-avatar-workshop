import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  WORKSHOP_TERMS_TEXT,
  WORKSHOP_TERMS_VERSION,
} from "../world/panel.mjs";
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
// Only submissions wait for file inspection. Ordinary clicks and page changes
// still use the short UI timeout set by the fixture.
const submissionTimeout = 90_000;

async function acceptTerms(form) {
  const check = form.locator("[name=termsAccepted]");
  assert.equal(await check.isChecked(), false);
  assert.equal(await check.isEnabled(), false);
  assert.ok(await form.locator("[type=submit]").isDisabled());
  await form.locator("[data-terms] summary").click();
  assert.equal(
    await form.locator("[data-terms-content]").textContent(),
    WORKSHOP_TERMS_TEXT,
  );
  await check.check();
  await form.locator("[data-terms] summary").click();
}

test("bundled agreement uses exactly the bytes recorded with submissions", async () => {
  assert.equal(
    WORKSHOP_TERMS_TEXT,
    await readFile(
      new URL("../server/workshop-terms.txt", import.meta.url),
      "utf8",
    ),
  );
});

async function avatarArchive() {
  const zip = new yazl.ZipFile();
  const chunks = [];
  const done = (async () => {
    for await (const chunk of zip.outputStream) chunks.push(chunk);
  })();
  zip.addBuffer(Buffer.from('{"id":"native-test"}'), "colors.json");
  zip.addBuffer(Buffer.from("item.".repeat(220000)), "sprites.txt", {
    compress: false,
  });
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
  "unconnected World keeps the marketplace private inside the native panel",
  enabled,
  async (t) => {
    const { mount } = await browserFixture(t);
    const { page, errors, calls } = await mount(null, { width: 390 });
    const code = page.locator("[name=code]");
    await code.waitFor();
    const link = page.locator('a[href$="api/auth/connect"]');
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    assert.equal(await code.getAttribute("type"), "password");
    await code.fill("ws1_" + "x".repeat(43));
    await page.locator("[data-form=exchange] [type=submit]").click();
    assert.equal(await code.inputValue(), "");
    assert.equal(
      calls.some((c) => c.method === "exchangeCode"),
      false,
    );
    assert.equal(await page.locator("[data-act=tools]").count(), 0);
    assert.equal(
      calls.some((c) => c.method === "marketAction"),
      false,
    );
    await page.locator("[data-page=terms]").click();
    assert.equal(
      await page.locator("[data-terms-content]").textContent(),
      WORKSHOP_TERMS_TEXT,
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
    await form.locator("[name=archive]").setInputFiles({
      name: "sample-avatar.zip",
      mimeType: "application/zip",
      buffer: zip,
    });
    const cards = await Promise.all([
      previewFixture(p, "A", "#b98764"),
      previewFixture(p, "B", "#518a77"),
    ]);
    await form.locator("[name=previews]").setInputFiles(
      Array.from({ length: 10 }, (_, i) => ({
        name: i + ".png",
        mimeType: "image/png",
        buffer: png,
      })),
    );
    await p.getByText(/预览最多 9 张/).waitFor();
    await form.locator("[name=previews]").setInputFiles(
      cards.map((buffer, i) => ({
        name: "preview-" + (i + 1) + ".png",
        mimeType: "image/png",
        buffer,
      })),
    );
    await form.locator("[name=coverIndex]").selectOption("1");
    await form.locator("[name=redistributionConfirmed]").check();
    await form.dispatchEvent("submit");
    assert.equal(
      maker.calls.some((c) => c.method === "uploadStart"),
      false,
    );
    await acceptTerms(form);
    await form.locator("[name=termsAccepted]").uncheck();
    assert.ok(await form.locator("[type=submit]").isDisabled());
    await form.locator("[name=termsAccepted]").check();
    // A changed work needs both confirmations again.
    await form.locator("[name=terms]").fill("仅供本地测试，不可商用");
    assert.equal(await form.locator("[name=termsAccepted]").isChecked(), false);
    assert.equal(
      await form.locator("[name=redistributionConfirmed]").isChecked(),
      false,
    );
    await form.locator("[name=termsAccepted]").check();
    assert.ok(await form.locator("[type=submit]").isDisabled());
    await form.locator("[name=redistributionConfirmed]").check();
    if (process.env.WORKSHOP_PANEL_SCREENSHOT)
      await form.screenshot({
        path: process.env.WORKSHOP_PANEL_SCREENSHOT,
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
    await p.locator("#mine").waitFor({ timeout: submissionTimeout });
    const submitted = (await (await request("maker", "mine")).json()).items[0];
    assert.equal(submitted.coverIndex, 1);
    assert.equal(submitted.previewCount, 2);
    assert.equal(submitted.author.kind, "human");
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
    assert.match(await p.locator(".cw .content").innerText(), /投稿账号/);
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
    await acceptTerms(form);
    await form.locator("[data-act=draft-clear]").click();
    await p.locator("[name=title]").fill("离开此账号 应清除的草稿");
    await acceptTerms(form);
    await maker.switchSubject("admin");
    await p.locator("[data-page=admin]").first().waitFor();
    await p.locator("[data-page=submit]").first().click();
    assert.equal(await p.locator("[name=title]").inputValue(), "");
    assert.ok(await form.locator("[name=termsAccepted]").isDisabled());
    assert.equal(await form.locator("[name=termsAccepted]").isChecked(), false);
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
    await p.locator("[data-act=disconnect]").click();
    await p.locator("[data-form=exchange]").waitFor();
    assert.equal(await p.locator("[data-act=disconnect]").count(), 0);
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
    await f.locator("[name=archive]").setInputFiles({
      name: "only-logo.zip",
      mimeType: "application/zip",
      buffer: await avatarArchive(),
    });
    await f.locator("[name=redistributionConfirmed]").check();
    await acceptTerms(f);
    await f.getByRole("button", { name: "提交审核" }).click();
    await page.locator("#mine").waitFor({ timeout: submissionTimeout });
    const pack = (await (await request("maker", "mine")).json()).items[0];
    assert.equal(pack.previewCount, 1);
    assert.equal(pack.coverIndex, 0);
    const cover = await request("maker", "packs/" + pack.id + "/previews/0");
    assert.equal(cover.status, 200);
    assert.equal(cover.headers.get("content-type"), "image/webp");
  },
);

test(
  "a prepared draft needs two fresh, work-specific confirmations in the panel",
  enabled,
  async (t) => {
    const { mount, request } = await browserFixture(t);
    const { page, world, errors } = await mount("maker", { width: 390 });
    const { outbox } = await world.webUi().invoke("market", "marketState", []);
    const folder = "agreement-draft",
      stage = join(outbox, folder);
    await mkdir(stage, { recursive: true });
    const metadata = {
      title: "隔离模型草稿",
      description: "手动确认",
      source: "本地测试",
      originalAuthor: "测试作者",
      worlds: ["desktop-pet"],
      tags: [],
      terms: "仅测试使用",
      coverIndex: 0,
      termsAccepted: true,
      termsVersion: WORKSHOP_TERMS_VERSION,
      redistributionConfirmed: true,
    };
    await writeFile(join(stage, "metadata.json"), JSON.stringify(metadata));
    await writeFile(join(stage, "archive.zip"), await avatarArchive());
    const prepare = () =>
      world
        .tools()
        .find((t) => t.name === "workshop_submit")
        .handler({ folder });
    await assert.rejects(prepare(), /未授权/);
    await page.locator("[data-act=tools]").click();
    const permissions = page.locator("[data-form=delegation]");
    for (const name of ["browse", "install", "submit"])
      assert.equal(
        await permissions.locator("[name=" + name + "]").isChecked(),
        false,
      );
    assert.ok(await permissions.locator("[name=install]").isDisabled());
    await permissions.locator("[name=submit]").check();
    await assert.rejects(prepare(), /未授权/);
    await permissions.locator("[type=submit]").click();
    await page.getByText("模型权限 · 1/3").waitFor();
    assert.deepEqual(
      (await world.webUi().invoke("market", "marketState")).toolAccess,
      { browse: false, install: false, submit: true },
    );
    await page.locator("[data-act=tools]").click();
    await prepare();
    await page.locator("[data-page=submit]").first().click();
    await page.locator(".cw-prepared-item > summary").click();
    const form = page.locator("[data-form=prepared]");
    assert.ok(
      (await page.locator(".cw-prepared-item").innerText()).includes(
        metadata.terms,
      ),
    );
    assert.equal(
      await form.locator("[name=redistributionConfirmed]").isChecked(),
      false,
    );
    await acceptTerms(form);
    assert.equal((await (await request("maker", "mine")).json()).total, 0);
    page.once("dialog", (d) => d.accept());
    await form.locator("[data-act=prepared-delete]").click();
    await form.waitFor({ state: "detached" });
    assert.ok((await readFile(join(stage, "archive.zip"))).length);
    await prepare();
    await page.locator("[data-act=prepared-refresh]").click();
    await page.locator(".cw-prepared-item > summary").click();
    await acceptTerms(form);
    await form.locator("[name=redistributionConfirmed]").check();
    await form.locator("[type=submit]").click();
    await form.waitFor({ state: "detached", timeout: submissionTimeout });
    const mine = await (await request("maker", "mine")).json();
    assert.equal(mine.total, 1);
    assert.equal(mine.items[0].status, "pending");
    assert.deepEqual(errors, []);
  },
);

test(
  "raw uploads, directory paths and grouped review work without external previews",
  enabled,
  async (t) => {
    const { mount, request } = await browserFixture(t);
    const maker = await mount("maker", { width: 390 });
    const p = maker.page;
    async function prepare(title) {
      await p.locator("[data-page=submit]").first().click();
      const f = p.locator("[data-form=upload]");
      for (const [name, value] of Object.entries({
        title,
        description: "纯文件",
        source: "自制",
        originalAuthor: "测试作者",
        terms: "仅供测试",
      }))
        await f.locator("[name=" + name + "]").fill(value);
      await f.locator("[name=worlds]").selectOption("assets");
      return f;
    }
    async function send(f, title) {
      await f.locator("[name=redistributionConfirmed]").check();
      await f.locator("[type=submit]").click();
      await p.locator("#mine").waitFor({ timeout: submissionTimeout });
      const list = await (await request("maker", "mine")).json();
      const pack = list.items.find((x) => x.title === title);
      assert.equal(pack.status, "pending");
      return (await request("admin", "packs/" + pack.id)).json();
    }
    const file = (name) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(name),
    });
    const first = await prepare("单文件");
    await first
      .locator("[data-files]")
      .setInputFiles([file("a.txt"), file("b.txt")]);
    await first.locator(".selected-files li").nth(1).waitFor();
    await acceptTerms(first);
    await first.locator("[name=redistributionConfirmed]").check();
    await first.locator("[name=archive]").setInputFiles(file("asset.txt"));
    await first.getByText("asset.txt", { exact: true }).waitFor();
    assert.equal(
      await first.locator("[name=termsAccepted]").isChecked(),
      false,
    );
    assert.equal(
      await first.locator("[name=redistributionConfirmed]").isChecked(),
      false,
    );
    await first.locator("[name=termsAccepted]").check();
    const raw = await send(first, "单文件");
    assert.deepEqual(
      raw.reviewItems
        .filter((x) => x.id.startsWith("file-"))
        .map((x) => x.label),
      ["asset.txt"],
    );
    const { outbox } = await maker.world
      .webUi()
      .invoke("market", "marketState", []);
    const dir = join(outbox, "测试素材");
    await mkdir(join(dir, "nested"), { recursive: true });
    for (let n = 0; n < 21; n++)
      await writeFile(join(dir, "nested", n + ".txt"), "asset " + n);
    const second = await prepare("文件夹");
    await second.locator("[data-folder]").setInputFiles(dir);
    await second.locator(".selected-files li").nth(20).waitFor();
    assert.ok(
      await p.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    );
    await acceptTerms(second);
    const folder = await send(second, "文件夹");
    const entries = folder.reviewItems.filter((x) => x.id.startsWith("file-"));
    assert.equal(entries.length, 21);
    assert.ok(entries.every((x) => x.label.startsWith("测试素材/nested/")));
    const admin = await mount("admin", {
      // Exercise the large-file branch without downloading a huge fixture.
      afterInvoke: (method, args, result) =>
        method === "marketAction" && args[1] === "pack"
          ? { ...result, archiveSize: 2 * 1024 ** 3 }
          : result,
    });
    const a = admin.page;
    await a.locator("[data-page=admin]").click();
    await a.locator('[data-review="' + folder.id + '"]').click();
    await a.locator("[name=reviewedFiles]").waitFor();
    await a.evaluate(() => {
      window.showSaveFilePicker = async () => {
        throw new DOMException("cancelled", "AbortError");
      };
    });
    await a.locator("[data-review-archive]").click();
    assert.equal(admin.calls.filter((c) => c.method === "fileStart").length, 0);
    await a.evaluate(() => {
      window.parts = [];
      window.showSaveFilePicker = async () => ({
        createWritable: async () => ({
          write: async (blob) => window.parts.push(blob),
          close: async () => {
            window.saved = new Blob(window.parts);
          },
          abort: async () => {
            window.parts = [];
          },
        }),
      });
    });
    await a.locator("[data-review-archive]").click();
    await a.waitForFunction(() => window.saved);
    const bytes = await a.evaluate(async () => [
      ...new Uint8Array(await window.saved.arrayBuffer()),
    ]);
    assert.equal(
      createHash("sha256").update(Buffer.from(bytes)).digest("hex"),
      folder.sha256,
    );
    for (const box of await a.locator("[name=reviewed]").all())
      await box.check();
    await a.locator("[data-act=review-approve]").click();
    assert.equal(
      admin.calls.some((c) => c.action === "review"),
      false,
    );
    await a.locator("[name=reviewedFiles]").check();
    await a.locator("[data-act=review-approve]").click();
    await a.locator("[data-tab=queue]").waitFor();
    assert.equal(
      (await (await request("admin", "packs/" + folder.id)).json()).status,
      "approved",
    );
    assert.deepEqual(maker.errors, []);
    assert.deepEqual(admin.errors, []);
  },
);

test(
  "a script stays pending after one vote; installing it needs separate human consent",
  enabled,
  async (t) => {
    const { mount, request } = await browserFixture(t);
    const maker = await mount("maker", { install: true });
    const admin = await mount("admin");
    const json = async (subject, path, options) => {
      const r = await request(subject, path, options),
        v = await r.json();
      assert.ok(r.ok, JSON.stringify(v));
      return v;
    };
    const write = (method, input) => ({
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    await json("reviewer", "me");
    await json(
      "admin",
      "admin/users/reviewer/role",
      write("PUT", { role: "reviewer" }),
    );
    const manifest = {
      id: "panel-avatar",
      manifest: 2,
      api: 2,
      entry: "figure.js",
      export: "draw",
      vocab: [],
      name: { zh: "测试" },
      about: { zh: "仅供测试" },
      needs: ["windows"],
    };
    const script = "export function draw() { return {}; }";
    const archive = new yazl.ZipFile(),
      chunks = [];
    archive.addBuffer(Buffer.from(JSON.stringify(manifest)), "figure.json");
    archive.addBuffer(Buffer.from(script), "figure.js");
    archive.addBuffer(png, "logo.png");
    archive.end();
    for await (const chunk of archive.outputStream) chunks.push(chunk);
    const body = new FormData();
    body.set(
      "metadata",
      JSON.stringify({
        title: "请求安装",
        description: "Test",
        source: "自制",
        originalAuthor: "测试",
        terms: "仅供测试",
        worlds: ["desktop-pet"],
        tags: [],
        coverIndex: 0,
        termsAccepted: true,
        termsVersion: WORKSHOP_TERMS_VERSION,
        redistributionConfirmed: true,
      }),
    );
    body.set("archive", new Blob([Buffer.concat(chunks)]), "install-test.zip");
    const { id } = await json("maker", "packs", { method: "POST", body });
    const a = admin.page;
    await a.locator("[data-page=admin]").click();
    await a.locator('[data-review="' + id + '"]').click();
    const vote = a.locator("[data-act=review-approve]");
    await vote.waitFor();
    for (const check of await a.locator("[name=reviewed]").all())
      await check.check();
    await vote.click();
    await a
      .locator("[role=status]")
      .filter({ hasText: "已确认 1/2" })
      .waitFor();
    assert.ok(await vote.isDisabled());
    const staff = await json("reviewer", "packs/" + id);
    assert.equal(staff.status, "pending");
    await json(
      "reviewer",
      "admin/packs/" + id + "/review",
      write("POST", {
        decision: "approve",
        reviewed: staff.reviewItems.map((x) => x.id),
      }),
    );
    const p = maker.page;
    const install = () =>
      maker.world
        .tools()
        .find((t) => t.name === "workshop_install")
        .handler({ packId: id, world: "desktop-pet" });
    await assert.rejects(install(), /未授权/);
    const toggle = p.locator("[data-act=tools]"),
      auth = p.locator("[data-form=delegation]");
    await toggle.click();
    await auth.locator("[name=install]").check();
    await auth.locator("[type=submit]").click();
    await p.getByText("模型权限 · 1/3").waitFor();
    await toggle.click();
    assert.equal(JSON.parse(await install()).status, "awaiting_confirmation");
    await p.locator("[data-page=installs]").first().click();
    const f = p.locator("[data-form=install]");
    await f.waitFor();
    const list = p.locator("[data-install-list]");
    assert.match(await list.innerText(), /figure\.js/);
    assert.match(await list.innerText(), /windows/);
    assert.ok((await list.innerText()).includes(staff.sha256));
    assert.ok(await f.locator("[type=submit]").isDisabled());
    await f.dispatchEvent("submit");
    assert.equal(
      maker.calls.some((c) => c.method === "installApprove"),
      false,
    );
    await f.locator("[data-discard-install]").click();
    await f.waitFor({ state: "detached" });
    await install();
    await p.getByText("刷新安装请求").click();
    await f.locator("[name=permissionsAccepted]").check();
    const state = await maker.world.webUi().invoke("market", "marketState");
    const {
      items: [plan],
    } = await maker.world
      .webUi()
      .invoke("market", "installList", [state.scopeId]);
    await assert.rejects(readFile(join(plan.directory, "figure.js")));
    await f.locator("[type=submit]").click();
    await f.waitFor({ state: "detached" });
    assert.equal(
      await readFile(join(plan.directory, "figure.js"), "utf8"),
      script,
    );
    await toggle.click();
    await auth.locator("[data-revoke-tools]").click();
    await p.getByText("模型权限 · 0/3").waitFor();
    await assert.rejects(install(), /未授权/);
    assert.deepEqual(maker.errors, []);
    assert.deepEqual(admin.errors, []);
  },
);
