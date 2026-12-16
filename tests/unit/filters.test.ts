import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, filterLabels, filterQuery, hasFilters, parseFilters, withFilter } from "@/lib/filters";

const d = (over: Record<string, unknown>) => ({ stage: "bod" as const, city: "Havenstad", transaction_type: "koop", agent_id: "a1", ...over }) as never;

describe("URL filters (L3)", () => {
  it("parses the four filters and drops unknown values", () => {
    assert.deepEqual(parseFilters(new URLSearchParams("makelaar=a1&fase=bod&plaats=Havenstad&soort=huur")), { makelaar: "a1", fase: "bod", plaats: "Havenstad", soort: "huur" });
    assert.deepEqual(parseFilters({ fase: "onzin", soort: "lease", plaats: " " }), {});
    assert.deepEqual(parseFilters({ fase: ["voorwaarden", "bod"] }), { fase: "voorwaarden" });
  });
  it("round-trips through the query string in a fixed order", () => {
    const f = { soort: "koop" as const, fase: "bod" as const };
    assert.equal(filterQuery(f), "?fase=bod&soort=koop");
    assert.deepEqual(parseFilters(new URLSearchParams(filterQuery(f).slice(1))), f);
    assert.equal(filterQuery({}), "");
  });
  it("adds and removes one filter without touching the others", () => {
    const f = { fase: "bod" as const };
    assert.deepEqual(withFilter(f, "plaats", "Lindewaard"), { fase: "bod", plaats: "Lindewaard" });
    assert.deepEqual(withFilter(f, "fase", undefined), {});
    assert.equal(hasFilters({}), false);
  });
  it("filters deals on every field, case-insensitive on place", () => {
    const deals = [d({}), d({ stage: "lead" }), d({ city: "Lindewaard" }), d({ transaction_type: "huur" }), d({ agent_id: "a2" }), d({ agent_id: null })];
    assert.equal(applyFilters(deals, { fase: "bod", plaats: "havenstad", soort: "koop", makelaar: "a1" }).length, 1);
    assert.equal(applyFilters(deals, { makelaar: "geen" }).length, 1);
    assert.equal(applyFilters(deals, {}).length, deals.length);
  });
  it("labels the active filters for the breadcrumb", () => {
    assert.deepEqual(filterLabels({ makelaar: "a1", fase: "voorwaarden", soort: "huur" }, { a1: "Sanne Verhoef" }).map((x) => x.label), ["Makelaar: Sanne Verhoef", "Fase: Voorwaarden", "Huur"]);
  });
});
