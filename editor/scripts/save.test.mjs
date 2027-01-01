// Install client and editor dependencies, build the editor, then run node --test scripts/save.test.mjs from editor.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const { chromium } = createRequire(new URL("../../client/package.json", import.meta.url))("playwright");

test("folder saves acknowledge only the edits and deletions they wrote", async (t) => {
  const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader"] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.route("http://localhost/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ path: fileURLToPath(new URL("../dist" + (path === "/" ? "/index.html" : path), import.meta.url)) });
  });
  await page.addInitScript(() => {
    const files = window.files = {};
    window.removed = [];
    window.folder = "first";
    async function pauseManifest(file) {
      if (file === "game.json") {
        const gate = window.pending = Promise.withResolvers();
        await gate.promise;
      }
    }
    function directory(name) {
      return {
        name,
        getDirectoryHandle: (child) => directory(name + "/" + child),
        removeEntry(file) {
          window.removed.push(name + "/" + file);
          delete files[name + "/" + file];
        },
        getFileHandle(file) {
          const path = name + "/" + file;
          return {
            getFile: async () => {
              await pauseManifest(file);
              return new File([JSON.stringify(files[path])], file);
            },
            createWritable: () => ({
              write: async (data) => {
                await pauseManifest(file);
                files[path] = JSON.parse(data);
              },
              close() {},
            }),
          };
        },
      };
    }
    window.showDirectoryPicker = () => directory(window.folder);
  });
  await page.goto("http://localhost/");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const name = page.getByLabel("Project name");
  const header = page.locator(".projectHeader p");
  const begin = async (action = "Save") => {
    await button(action).click();
    await page.waitForFunction(() => window.pending);
  };
  const finish = async (fail = false) => {
    await page.evaluate((fail) => {
      if (fail) window.pending.reject(new Error("write failed"));
      else window.pending.resolve();
      delete window.pending;
    }, fail);
    await page.waitForFunction(() => !document.querySelector(".fileActions button:disabled"));
  };

  await begin();
  await name.fill("Later edits");
  await finish();
  assert.equal(await name.inputValue(), "Later edits");
  assert.match(await header.innerText(), /first .*\*/);
  assert.equal(await page.evaluate(() => files["first/game.json"].displayName), "New Game");

  await page.getByLabel("X", { exact: true }).fill("1");
  await button("Create Chunk").click();
  await button("conversations").click();
  await button("Create Conversation").click();
  await button("quests").click();
  await button("Create Quest").click();
  await page.evaluate(() => { window.folder = "copy"; });
  await begin("Save As");
  for (const action of ["New", "Open Project", "Save", "Save As"]) {
    assert.ok(await button(action).isDisabled(), action);
  }
  await page.locator(".sectionHeader").first().getByText("Delete").click();
  await button("conversations").click();
  await page.locator(".sectionHeader").first().getByText("Delete").click();
  await finish();
  assert.match(await header.innerText(), /copy .*\*.*conversations 0.*quests 0/);

  await button("chunks").click();
  await begin();
  await page.locator(".chunkGridCell").last().getByText("Delete").click();
  await finish();
  assert.match(await header.innerText(), /\*.*chunks 1/);
  const removed = () => page.evaluate(() => window.removed);
  assert.deepEqual(await removed(), ["copy/conversations/new_conversation.json", "copy/quests/new_quest.json"]);

  await begin();
  await finish(true);
  assert.match(await header.innerText(), /\*/);
  await begin();
  await finish();
  assert.deepEqual(await removed(), [
    "copy/conversations/new_conversation.json", "copy/quests/new_quest.json", "copy/chunks/chunk_1_0.json",
  ]);
  assert.doesNotMatch(await header.innerText(), /\*/);
  assert.equal(await page.evaluate(() => files["copy/game.json"].displayName), "Later edits");

  await begin();
  const environment = page.getByLabel("Environment");
  await environment.selectOption("dungeon");
  await finish();
  assert.equal(await environment.inputValue(), "dungeon");
  assert.match(await header.innerText(), /\*/);

  await button("New").click();
  assert.equal(await name.inputValue(), "New Game");
  await begin("Open Project");
  assert.equal(await page.locator(".fileActions button:enabled").count(), 0);
  assert.ok(await page.locator(".appShell").evaluate(element => element.inert));
  await finish();
  assert.equal(await name.inputValue(), "Later edits");
  assert.doesNotMatch(await header.innerText(), /\*/);
});
