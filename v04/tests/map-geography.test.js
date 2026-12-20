import test from "node:test";
import assert from "node:assert/strict";
import { countryMatchesFeature, regionMatchesFeature } from "../map-geography.js";

test("country matching supports localized names and ISO-2 map properties", () => {
  const country={type:"country",countryCode:null,names:{local:"Россия",international:"Russia",aliases:[]}};
  const feature={properties:{name:"Russia","ISO3166-1-Alpha-2":"RU","ISO3166-1-Alpha-3":"RUS"}};
  assert.equal(countryMatchesFeature(country,feature,"ru"),true);
  assert.equal(countryMatchesFeature(country,feature,"en"),true);
});

test("country matching prefers a matching ISO-2 code", () => {
  const country={countryCode:"RU",names:{local:"Россия",international:"Russia",aliases:[]}};
  const feature={properties:{name:"Russian Federation","ISO3166-1-Alpha-2":"RU"}};
  assert.equal(countryMatchesFeature(country,feature,"ru"),true);
});

test("region matching recognizes local and alternate names", () => {
  const region={names:{local:"Ленинградская область",international:"Leningrad Oblast",aliases:[]}};
  const feature={properties:{name:"Leningrad",name_local:"Ленинградская область",name_ru:"Ленинградская область",name_alt:"Leningradskaya Oblast"}};
  assert.equal(regionMatchesFeature(region,feature),true);
});

test("region matching accepts geoBoundaries shapeName", () => {
  const region={names:{local:"California",international:"California",aliases:[]}};
  const feature={properties:{shapeName:"California",shapeISO:"USA-CA"}};
  assert.equal(regionMatchesFeature(region,feature),true);
});

test("country matching supports Natural Earth 1:110m properties", () => {
  const country={countryCode:"US",names:{local:"США",international:"United States",aliases:[]}};
  const feature={properties:{ADMIN:"United States of America",NAME:"United States",ISO_A2_EH:"US",ADM0_A3:"USA"}};
  assert.equal(countryMatchesFeature(country,feature,"ru"),true);
});

test("Natural Earth ISO helper fields select the local Russia region dataset", async () => {
  const { countryIso2FromFeature, countryIso3FromFeature } = await import("../map-geography.js");
  const russia={properties:{ADMIN:"Russia",ISO_A2_EH:"RU",ADM0_A3:"RUS"}};
  assert.equal(countryIso2FromFeature(russia),"RU");
  assert.equal(countryIso3FromFeature(russia),"RUS");
});
