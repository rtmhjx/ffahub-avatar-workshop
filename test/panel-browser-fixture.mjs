import { once } from "node:events";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import workshop from "../world/index.mjs";

const token = (subject) => "ws1_" + subject[0].toUpperCase().repeat(43);
const repo = fileURLToPath(new URL("../", import.meta.url));
export const browserEnabled = Boolean(
  process.env.WORKSHOP_TEST_PYTHON && process.env.WORKSHOP_TEST_PLAYWRIGHT,
);

export async function browserFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "workshop-panel-"));
  let browser;
  const service = spawn(
    process.env.WORKSHOP_TEST_PYTHON,
    ["-u", join(repo, "tests", "panel_service_fixture.py")],
    {
      cwd: repo,
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
      env: {
        ...process.env,
        PYTHONPATH: repo,
        WORKSHOP_DATA_DIR: join(directory, "data"),
        WORKSHOP_EGRESS_KIB_S: "32768",
        WORKSHOP_BOOTSTRAP_SUBJECT: "admin",
      },
    },
  );
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      if (service.exitCode === null && !service.signalCode) {
        service.kill();
        await once(service, "exit");
      }
      await rm(directory, { recursive: true, force: true });
    }
  });
  const [line] = await Promise.race([
    once(service.stdout, "data"),
    once(service, "exit").then(() => {
      throw Error("Fixture failed to start");
    }),
  ]);
  const base = "http://127.0.0.1:" + Number(String(line).trim()) + "/";
  const previousTarget = process.env.AVATAR_WORKSHOP_URL;
  process.env.AVATAR_WORKSHOP_URL = base;
  t.after(() => {
    if (previousTarget === undefined) delete process.env.AVATAR_WORKSHOP_URL;
    else process.env.AVATAR_WORKSHOP_URL = previousTarget;
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + "api/health")).ok) break;
    } catch {}
    await sleep(30);
  }
  const { chromium } = createRequire(import.meta.url)(
    process.env.WORKSHOP_TEST_PLAYWRIGHT,
  );
  const selectedBrowser = process.env.WORKSHOP_TEST_BROWSER;
  browser = await chromium.launch({
    ...(selectedBrowser === "bundled"
      ? {}
      : selectedBrowser?.includes("/") || selectedBrowser?.includes("\\")
        ? { executablePath: selectedBrowser }
        : { channel: selectedBrowser || "chrome" }),
    headless: true,
  });

  async function mount(initial = "maker", options = {}) {
    let subject = initial;
    const secrets = new Map();
    const cfg = {
      ...workshop.defaults(),
      marketUrl: base,
      submitEnabled: true,
      installEnabled: Boolean(options.install),
      figuresDir: join(directory, "figures"),
    };
    const world = workshop.create({
      cfg,
      dataDir: directory,
      secret: (key) => secrets.get(key) ?? (subject ? token(subject) : ""),
      storeSecret: (key, value) => secrets.set(key, value),
    });
    const calls = [],
      errors = [];
    const page = await browser.newPage({
      viewport: { width: options.width || 1100, height: 850 },
      acceptDownloads: true,
    });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(String(e)));
    const web = () => world.webUi();
    await page.exposeFunction("panelBridge", async (method, args = []) => {
      calls.push({
        method,
        action: method === "marketAction" ? args[1] : null,
      });
      const result = await web().invoke("market", method, args);
      if (options.afterInvoke)
        return (await options.afterInvoke(method, args, result)) ?? result;
      return result;
    });
    const origin = "http://panel.test";
    await page.route("**/*", async (route) => {
      const { origin: requestOrigin, pathname } = new URL(
        route.request().url(),
      );
      if (requestOrigin !== origin) return route.abort("blockedbyclient");
      if (pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset=utf-8><main id="root"></main>',
        });
      if (!/^\/world\/[a-zA-Z0-9_-]+\.(?:mjs|js|css)$/.test(pathname))
        return route.fulfill({ status: 404 });
      const body = await readFile(resolve(repo, "." + pathname));
      return route.fulfill({
        body,
        contentType: pathname.endsWith(".css") ? "text/css" : "text/javascript",
      });
    });
    await page.goto(origin + "/#/provider/world%3Aavatar-workshop/market");
    await page.evaluate(async () => {
      const { default: panel } = await import("/world/panel.mjs");
      const root = document.getElementById("root");
      const lifecycle = new AbortController();
      window.abortPanel = () => lifecycle.abort();
      const el = (tag, text) =>
        Object.assign(document.createElement(tag), { textContent: text || "" });
      const ui = {
        sheet: ({ title, desc, description }) => {
          const section = el("section"),
            body = el("div");
          section.append(el("h2", title), el("p", desc || description), body);
          return { el: section, body };
        },
        msgline: (text) => el("p", text),
        input: (props) => Object.assign(el("input"), props || {}),
      };
      const invoke = (method, args = []) => window.panelBridge(method, args);
      const invokeBinary = async (method, args = []) => {
        const { $binary } = await invoke(method, args);
        return new Blob(
          [Uint8Array.from(atob($binary.base64), (c) => c.charCodeAt(0))],
          { type: $binary.mime },
        );
      };
      await panel.panels.market.mount({
        root,
        ui,
        language: "zh",
        memo: new Map(),
        signal: lifecycle.signal,
        invoke,
        invokeBinary,
      });
    });
    return {
      page,
      world,
      calls,
      errors,
      switchSubject: async (next) => {
        subject = next;
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      },
    };
  }
  const request = (subject, path, opts) =>
    fetch(base + "api/" + path, {
      ...opts,
      headers: { authorization: "Bearer " + token(subject), ...opts?.headers },
    });
  return { mount, request, base };
}
export async function previewFixture(page, label, color) {
  const data = await page.evaluate(
    ({ label, color }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 250;
      const g = canvas.getContext("2d");
      const gradient = g.createLinearGradient(0, 0, 400, 250);
      gradient.addColorStop(0, "#183655");
      gradient.addColorStop(1, color);
      g.fillStyle = gradient;
      g.fillRect(0, 0, 400, 250);
      g.fillStyle = "#ffffff45";
      g.beginPath();
      g.arc(335, 60, 95, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#fff";
      g.font = "24px sans-serif";
      g.fillText("隔离验收 · 预览图", 24, 58);
      g.font = "bold 68px sans-serif";
      g.fillText(label, 24, 177);
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { label, color },
  );
  return Buffer.from(data, "base64");
}
