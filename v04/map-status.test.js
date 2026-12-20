import test from "node:test";
import assert from "node:assert/strict";
import { countryHasVisitedDescendant, regionHasVisitedDescendant } from "./map-status.js";

const hierarchy = (countryStatus, regionStatus, cityStatus) => [
  {id:"au",type:"country",status:countryStatus,parentId:null},
  {id:"vic",type:"region",status:regionStatus,parentId:"au"},
  {id:"mel",type:"city",status:cityStatus,parentId:"vic"}
];

test("visiting a city never marks its region or country polygon as fully visited", () => {
  const entities = hierarchy("none","none","visited");
  assert.equal(countryHasVisitedDescendant(entities,"au"),true);
  assert.equal(regionHasVisitedDescendant(entities,"vic"),true);
  assert.equal(entities[0].status,"none");
  assert.equal(entities[1].status,"none");
});

test("visiting a region marks only that region; country remains partial", () => {
  const entities = hierarchy("none","visited","none");
  assert.equal(countryHasVisitedDescendant(entities,"au"),true);
  assert.equal(regionHasVisitedDescendant(entities,"vic"),false);
  assert.equal(entities[0].status,"none");
  assert.equal(entities[1].status,"visited");
});

test("visiting a country is independent of child statuses", () => {
  const entities = hierarchy("visited","none","none");
  assert.equal(entities[0].status,"visited");
  assert.equal(entities[1].status,"none");
  assert.equal(entities[2].status,"none");
});

test("wishlist and none descendants do not indicate partial visits", () => {
  assert.equal(countryHasVisitedDescendant(hierarchy("none","wishlist","none"),"au"),false);
  assert.equal(regionHasVisitedDescendant(hierarchy("none","none","wishlist"),"vic"),false);
});

test("descendant traversal is safe for malformed parent cycles", () => {
  const entities = [
    {id:"a",status:"none",parentId:"b"},
    {id:"b",status:"visited",parentId:"a"}
  ];
  assert.equal(countryHasVisitedDescendant(entities,"a"),true);
});
