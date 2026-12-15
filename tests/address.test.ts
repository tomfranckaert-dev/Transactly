// Unit tests for the PDOK address helpers. Run with: npm test
// Uses Node's built-in test runner (no extra dependency).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatPostcode,
  isValidAddressId,
  normaliseQuery,
  parseLookup,
  parsePoint,
  parseSuggest,
  suggestUrl,
} from "../src/lib/address";

const ID = "adr-0123456789abcdef0123456789abcdef";

test("normaliseQuery trims, collapses spaces and rejects too-short input", () => {
  assert.equal(normaliseQuery("  Godsplein   4  "), "Godsplein 4");
  assert.equal(normaliseQuery("a"), null);
  assert.equal(normaliseQuery(""), null);
  assert.equal(normaliseQuery(null), null);
  assert.equal(normaliseQuery("x".repeat(150))?.length, 100);
});

test("suggestUrl asks only for addresses and encodes the query", () => {
  const url = new URL(suggestUrl("Godsplein 4 Hulst"));
  assert.equal(url.searchParams.get("q"), "Godsplein 4 Hulst");
  assert.equal(url.searchParams.get("fq"), "type:adres");
});

test("isValidAddressId accepts PDOK ids and rejects anything else", () => {
  assert.equal(isValidAddressId(ID), true);
  assert.equal(isValidAddressId("adr-123"), false);
  assert.equal(isValidAddressId("../etc/passwd"), false);
  assert.equal(isValidAddressId(""), false);
});

test("formatPostcode adds the space", () => {
  assert.equal(formatPostcode("4561ab"), "4561 AB");
  assert.equal(formatPostcode("4561 AB"), "4561 AB");
  assert.equal(formatPostcode(null), "");
});

test("parsePoint reads WKT as lng/lat", () => {
  assert.deepEqual(parsePoint("POINT(4.0517 51.2817)"), { lng: 4.0517, lat: 51.2817 });
  assert.equal(parsePoint("nonsense"), null);
  assert.equal(parsePoint(undefined), null);
});

test("parseSuggest keeps address docs with id and label", () => {
  const json = {
    response: {
      numFound: 3,
      docs: [
        { type: "adres", weergavenaam: "Voorbeeldstraat 1, 1234AB Plaats", id: ID, score: 9 },
        { type: "weg", weergavenaam: "Voorbeeldstraat, Plaats", id: "wgd-1", score: 5 },
        { type: "adres", weergavenaam: "", id: "adr-x" },
      ],
    },
  };
  assert.deepEqual(parseSuggest(json), [{ id: ID, label: "Voorbeeldstraat 1, 1234AB Plaats" }]);
  assert.deepEqual(parseSuggest({}), []);
  assert.deepEqual(parseSuggest(null), []);
});

test("parseLookup builds the address with letter and addition", () => {
  const json = {
    response: {
      docs: [{
        id: ID,
        type: "adres",
        straatnaam: "Voorbeeldstraat",
        huisnummer: 12,
        huisletter: "A",
        huisnummertoevoeging: "1",
        postcode: "1234AB",
        woonplaatsnaam: "Plaats",
        gemeentenaam: "Gemeente",
        provincienaam: "Zeeland",
        centroide_ll: "POINT(3.9 51.3)",
        adresseerbaarobject_id: "0000010000000001",
      }],
    },
  };
  assert.deepEqual(parseLookup(json), {
    id: ID,
    address: "Voorbeeldstraat 12A-1",
    postcode: "1234 AB",
    city: "Plaats",
    municipality: "Gemeente",
    province: "Zeeland",
    lat: 51.3,
    lng: 3.9,
    bagObjectId: "0000010000000001",
  });
});

test("parseLookup prefers huis_nlt and handles missing coordinates", () => {
  const json = { response: { docs: [{ id: ID, straatnaam: "Laan", huis_nlt: "7B", huisnummer: 7, postcode: "1111AA", woonplaatsnaam: "Dorp" }] } };
  const a = parseLookup(json);
  assert.equal(a?.address, "Laan 7B");
  assert.equal(a?.lat, null);
});

test("parseLookup returns null when required fields are missing", () => {
  assert.equal(parseLookup({ response: { docs: [{ id: ID, straatnaam: "Laan" }] } }), null);
  assert.equal(parseLookup({ response: { docs: [] } }), null);
});
