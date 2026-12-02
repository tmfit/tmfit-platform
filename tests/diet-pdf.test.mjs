import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Run the diet parser and food grouping without loading the Next.js page or JSX.
const source = readFileSync(new URL("../app/page.js", import.meta.url), "utf8");
const parserSource = source.slice(
  source.indexOf("const DIET_EXTRACT_START"),
  source.indexOf("function cleanWorkoutPdfLine")
);
const groupingSource = source.slice(
  source.indexOf("function buildDietFoodGroups"),
  source.indexOf("function DietFoodLines")
);

function dietParser(pages = []) {
  const pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: pages.length,
        getPage: async (number) => ({
          getTextContent: async () => ({ items: pages[number - 1] })
        })
      })
    })
  };
  return runInNewContext(
    `${parserSource}
    ${groupingSource}
    ({ extractDietPdfForApp, dietExtractedInfo, buildDietFoodGroups });`,
    { window: { pdfjsLib } }
  );
}

function pdfTextItems(...lines) {
  return lines.flatMap((line, row) =>
    (Array.isArray(line) ? line : [line]).map((str, column) => ({
      str,
      transform: [1, 0, 0, 1, column * 25, 400 - row * 15]
    }))
  );
}

test("diet PDF import skips page numbers between a food and its alternatives", async () => {
  const parser = dietParser([
    pdfTextItems("WEEK 1 - ALIMENTI", "PRANZO", "Opzione 1", "200g tofu", ["Pag.", "1", "/", "2"]),
    pdfTextItems("oppure 180g tempeh", "Opzione 2", "150g ceci", "Note al pasto Vedi pag. 2 per il condimento", "Pagina 2 di 2")
  ]);
  const file = { name: "dieta.pdf", arrayBuffer: async () => new ArrayBuffer(0) };
  const parsed = await parser.extractDietPdfForApp(file, "options_pdf");
  const [first, second] = parsed.optionGroups[0].options;

  assert.deepEqual([...first.items], ["200g tofu", "oppure 180g tempeh"]);
  assert.deepEqual([...second.items], ["150g ceci"]);
  assert.deepEqual([...second.notes], ["Vedi pag. 2 per il condimento"]);
});

test("previously saved diet cards group alternatives with the food before the footer", () => {
  const parser = dietParser();
  const extracted = {
    format: "options_pdf",
    optionGroups: [{ meal: "Pranzo", options: [{
      title: "Opzione 1",
      items: ["200g tofu", "Pag. 1/2", "oppure 180g tempeh", "Pag. 2/2"]
    }] }]
  };
  const notes = `TMFIT_DIET_EXTRACT_START\n${JSON.stringify(extracted)}\nTMFIT_DIET_EXTRACT_END`;
  const diet = parser.dietExtractedInfo({ notes });
  const option = diet.optionGroups[0].options[0];
  const { blocks } = parser.buildDietFoodGroups(option.items, option.notes);

  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].text, "200g tofu");
  assert.deepEqual([...blocks[0].alternatives], ["oppure 180g tempeh"]);
});
