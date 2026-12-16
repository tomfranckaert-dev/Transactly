import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { namesPriceAsMinus, themesOf, topThemes } from "@/lib/feedback";
import { generateHavenstad } from "@/lib/seed/havenstad";

describe("themesOf", () => {
  it("reads price as a minus in its common phrasings", () => {
    for (const f of ["Mooi huis, maar te duur voor wat het is.", "Vindt de vraagprijs aan de hoge kant, denkt na.", "Ziet het zitten, maar niet voor deze prijs.", "Prijs te hoog in vergelijking met de buurt.", "Zou ruim onder de vraagprijs bieden.", "Vraagprijs past niet bij de staat van de keuken."]) {
      assert.equal(namesPriceAsMinus(f), true, f);
    }
  });
  it("does not read every mention of the price as a minus", () => {
    assert.equal(namesPriceAsMinus("Scherp geprijsd, komt met bod."), false);
    assert.equal(namesPriceAsMinus("Woonkamer ruim gevonden, overweegt bod."), false);
  });
  it("finds several themes with their sign", () => {
    assert.deepEqual(themesOf("Vraagprijs past niet bij de staat van de keuken."), [{ theme: "Prijs", sign: "min" }, { theme: "Keuken", sign: "min" }]);
    assert.deepEqual(themesOf("Enthousiast over de lichtinval, vraagt naar VvE-stukken."), [{ theme: "Lichtinval", sign: "plus" }]);
    assert.deepEqual(themesOf("Geen buitenruimte, haakt af."), [{ theme: "Tuin en buitenruimte", sign: "min" }]);
    assert.deepEqual(themesOf(null), []);
  });
  it("classifies every phrase the demo generator writes for a sale", () => {
    const d = generateHavenstad({ today: "2026-12-16" });
    const koop = new Set(d.deals.filter((x) => x.kind === "koop").map((x) => x.key));
    const unread = Array.from(new Set(d.viewings.filter((v) => koop.has(v.deal) && v.feedback && themesOf(v.feedback).length === 0).map((v) => v.feedback)));
    // Neutral notes without a theme are fine, but they should be the exception.
    assert.ok(unread.length <= 2, unread.join(" | "));
  });
});

describe("topThemes", () => {
  it("counts viewings per theme and keeps the top 3 per sign", () => {
    const t = topThemes(["Te duur.", "Prijs te hoog.", "Mooie tuin, te duur.", "Licht en ruim.", "Veel licht.", "Parkeren lastig.", "Keuken moet vervangen.", "Geen tuin."]);
    assert.deepEqual(t.min.map((x) => x.theme), ["Prijs", "Keuken", "Parkeren"]);
    assert.equal(t.min[0]!.count, 3);
    assert.deepEqual(t.plus.map((x) => x.theme), ["Lichtinval", "Ruimte en indeling", "Tuin en buitenruimte"]);
  });
});
