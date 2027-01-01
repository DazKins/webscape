// Run after pnpm run build. Serve the built client and simulate the server entirely in Playwright.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader"] });
after(() => browser.close());

async function openGame(t, username = "") {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  t.after(() => page.close());
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  t.after(() => assert.deepEqual(errors, []));

  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/auth/session") {
      return route.fulfill({ json: { authenticated: true, accountId: "player", username } });
    }
    const file = new URL(`../dist${path === "/" ? "/index.html" : path}`, import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });

  let socket;
  const send = (type, data) => socket.send(JSON.stringify({ metadata: { type }, data }));
  function enterWorld(displayName) {
    send("world", { displayName, chunkSize: { x: 4, y: 4 }, atlas: [] });
    send("chunkUpdate", { load: [{
      coordinate: { x: 0, y: 0 }, terrain: Array(16).fill("grass"), heights: Array(16).fill(0), walls: [],
    }] });
    send("gameUpdate", { serverTick: 1, entities: [] });
  }
  await page.routeWebSocket("**/ws", ws => {
    socket = ws;
    enterWorld("Willowbrook");
    ws.onMessage(message => {
      const { type, data } = JSON.parse(message);
      if (type !== "register") return;
      if (username) send("registrationFailed", { reason: "username is too long" });
      else if (data.name === "Taken") send("registrationFailed", { reason: "Name already in use" });
      else send("registered", { entityId: "player", name: data.name });
    });
  });
  await page.goto("http://localhost/");
  return { page, send, enterWorld };
}

test("observer world allows name entry and retry, then covers initial loading and travel", async t => {
  const { page, send, enterWorld } = await openGame(t);
  const name = page.getByLabel("Display name");
  const submit = page.getByRole("button", { name: "Start my adventure" });
  await name.click();
  assert.equal(await page.locator(".mapLoading").isVisible(), false);
  await name.fill("Taken");
  await submit.click();
  await page.getByText("Name already in use").waitFor();
  await name.click();
  await name.fill("Willow");
  await submit.click();

  async function finishLoading(area) {
    const cover = page.getByRole("status").filter({ hasText: area });
    await cover.click({ trial: true });
    send("gameUpdate", { serverTick: 2, entities: [
      { entityId: "player", componentId: "position", data: { x: 1, y: 1 } },
    ] });
    await page.locator(".mapLoading").waitFor({ state: "hidden" });
  }
  await finishLoading("Willowbrook");
  enterWorld("Market");
  await finishLoading("Market");
});

test("a rejected provider username leaves the error and reconnect button accessible", async t => {
  const { page } = await openGame(t, "x".repeat(65));
  await page.getByRole("alert").filter({ hasText: "username is too long" }).waitFor();
  await page.getByRole("button", { name: "Reconnect" }).click({ trial: true });
  assert.equal(await page.locator(".mapLoading").isVisible(), false);
});
