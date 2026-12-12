import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const windows = config.app.windows;
const main = windows.find((window) => window.label === "main");
const splash = windows.find((window) => window.label === "splashscreen");

function report(testId, testName, check) {
  try {
    check();
    console.log(`RESULT: PASS\nTEST ID: ${testId}\nTEST NAME: ${testName}`);
  } catch (error) {
    console.error(`RESULT: FAIL\nTEST ID: ${testId}\nTEST NAME: ${testName}\nERROR: ${error.message}`);
    process.exitCode = 1;
  }
}

report("TC-MD-01-WINDOW-001", "main window opens to the display work area", () => {
  assert.ok(main, "main window is missing from tauri.conf.json");
  assert.equal(main.maximized, true);
  assert.notEqual(main.fullscreen, true);
});

report("TC-MD-01-WINDOW-002", "splash window keeps its independent presentation", () => {
  assert.ok(splash, "splashscreen window is missing from tauri.conf.json");
  assert.notEqual(splash.maximized, true);
  assert.notEqual(splash.fullscreen, true);
});
