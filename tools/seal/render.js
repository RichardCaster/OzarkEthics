// Renders seal.html to render-full.png (the whole seal) and render-mark.png
// (the center alone, for favicons). Run build.py first and build.py --icons after.
const path = require("path");
const { chromium } = require("playwright");

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 4 })).newPage();
  await p.goto("file://" + path.join(__dirname, "seal.html"));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  await p.locator("svg").screenshot({ path: path.join(__dirname, "render-full.png"), omitBackground: true });
  await p.evaluate(() => {
    document.getElementById("words").style.display = "none";
    const svg = document.querySelector("svg");
    svg.setAttribute("viewBox", "57 57 286 286");
    svg.querySelectorAll(":scope > circle").forEach((c) => (c.style.display = "none"));
  });
  await p.locator("svg").screenshot({ path: path.join(__dirname, "render-mark.png"), omitBackground: true });
  await b.close();
})();
