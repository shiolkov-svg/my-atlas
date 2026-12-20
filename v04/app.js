import { createEntity, addNote, updateNote, removeNote, removeEntity, importAtlas, exportAtlas } from "./data-model.js";
import { createLocalStorageAdapter } from "./storage.js";
import { createNominatimProvider, toCityEntityFields } from "./geo-search.js";
import { t, getDisplayName, getLanguage } from "./i18n.js";
import { countryMatchesFeature, countryIso2FromFeature, countryIso3FromFeature, regionMatchesFeature } from "./map-geography.js";

const $ = id => document.getElementById(id);
const storage = createLocalStorageAdapter();
const geo = createNominatimProvider();
let atlas = storage.load();
let language = getLanguage(atlas.preferences?.interfaceLanguage || "ru");
let selectedEntityId = null;
let selectedCountryOnMap = null;
let pendingDuplicate = null;
let map, countryLayer, regionLayer, cityLayer;
let countryFeatures = [];
const regionBoundaryLoads = new Map();

const words = {
  ru: {
    eyebrow:"ВАШ ЛИЧНЫЙ АТЛАС",headline:"Мир, который вы открыли.",subhead:"Города, регионы, места и личные впечатления — на одной карте.",
    countries:"Стран",cities:"Городов",regions:"Регионов",notes:"Заметок",mapTitle:"КАРТА ПУТЕШЕСТВИЙ",mapCaption:"Нажмите на страну, чтобы открыть её карточку",hasRecords:"Есть записи",noRecords:"Пока пусто",
    geography:"ВАША ГЕОГРАФИЯ",myPlaces:"Мои места",addRecord:"Добавить запись",empty:"Атлас пока пуст. Добавьте первую запись.",personalArchive:"ЛИЧНЫЙ АРХИВ",allTypes:"Все объекты",allStatuses:"Все статусы",countriesFilter:"Страны",regionsFilter:"Регионы",citiesFilter:"Города",placesFilter:"Места",searchPlaces:"Поиск по атласу",searchPlaceholder:"Найти страну, регион или город",noMatches:"Ничего не найдено. Измените поиск или фильтры.",showing:"Показано",of:"из",
    archiveHeadline:"Не только где вы были. Но и что запомнилось.",archiveText:"Добавляйте к странам, городам и отдельным местам заметки — впечатления, детали поездки и то, к чему захочется вернуться.",
    archiveTip:"У каждого объекта может быть несколько заметок.",newRecord:"НОВАЯ ЗАПИСЬ",addPlace:"Добавить место",type:"Тип записи",status:"Статус",name:"Название",country:"Страна",region:"Регион / область",city:"Город",
    findCity:"Найти город и регион",geoHint:"Поиск запускается только по нажатию.",visitDate:"Дата посещения",firstNote:"Первое впечатление (необязательно)",cancel:"Отмена",save:"Сохранить",
    objectCard:"КАРТОЧКА ОБЪЕКТА",addNote:"＋ Добавить заметку",newNote:"Новая заметка",noteDate:"Дата заметки",footer:"ЛИЧНАЯ КАРТА ВАШИХ ПУТЕШЕСТВИЙ",
    visited:"Посещено",wishlist:"Хочу посетить",none:"Не отмечено",countryType:"Страна",regionType:"Регион",cityType:"Город",placeType:"Место",
    delete:"Удалить",emptyNotes:"Заметок пока нет.",chooseResult:"Выберите найденный вариант:",noResults:"Ничего не найдено. Проверьте написание или попробуйте другой запрос.",
    searchError:"Не удалось выполнить поиск. Попробуйте позже.",enterCity:"Сначала введите название города в поле «Город».",enterName:"Укажите название записи.",
    needCountry:"Укажите страну, чтобы связать запись с географией.",duplicate:"Такая запись уже есть в атласе.",saved:"Запись добавлена.",confirmDelete:"Удалить эту запись?",
    exportDone:"Резервная копия подготовлена.",importConfirm:"Импорт заменит текущие данные атласа. Продолжить?",importDone:"Данные импортированы.",
    mapNoCountry:"В атласе пока нет записей об этой стране. Добавить страну или город?",countryHas:"Объектов в атласе:"
  },
  en: {
    eyebrow:"YOUR PERSONAL ATLAS",headline:"A world you have discovered.",subhead:"Cities, regions, places and personal impressions — on one map.",
    countries:"Countries",cities:"Cities",regions:"Regions",notes:"Notes",mapTitle:"TRAVEL MAP",mapCaption:"Select a country to open its card",hasRecords:"Has records",noRecords:"Not yet",
    geography:"YOUR GEOGRAPHY",myPlaces:"My places",addRecord:"Add a record",empty:"Your atlas is empty. Add your first record.",personalArchive:"PERSONAL ARCHIVE",allTypes:"All objects",allStatuses:"All statuses",countriesFilter:"Countries",regionsFilter:"Regions",citiesFilter:"Cities",placesFilter:"Places",searchPlaces:"Search the atlas",searchPlaceholder:"Find a country, region or city",noMatches:"No matches. Change the search or filters.",showing:"Showing",of:"of",
    archiveHeadline:"Not only where you went, but what stayed with you.",archiveText:"Add notes to countries, cities and individual places — impressions, trip details and things worth remembering.",
    archiveTip:"Every object can have multiple notes.",newRecord:"NEW RECORD",addPlace:"Add a place",type:"Record type",status:"Status",name:"Name",country:"Country",region:"Region / state",city:"City",
    findCity:"Find city and region",geoHint:"Search starts only when you click.",visitDate:"Visit date",firstNote:"First impression (optional)",cancel:"Cancel",save:"Save",
    objectCard:"OBJECT CARD",addNote:"＋ Add a note",newNote:"New note",noteDate:"Note date",footer:"A PERSONAL MAP OF YOUR TRAVELS",
    visited:"Visited",wishlist:"Want to visit",none:"Not marked",countryType:"Country",regionType:"Region",cityType:"City",placeType:"Place",
    delete:"Delete",emptyNotes:"No notes yet.",chooseResult:"Choose a search result:",noResults:"No results. Check the spelling or try another query.",
    searchError:"Search failed. Please try again later.",enterCity:"Enter a city name in the City field first.",enterName:"Enter a record name.",
    needCountry:"Enter a country to link this record to a location.",duplicate:"This record already exists in your atlas.",saved:"Record added.",confirmDelete:"Delete this record?",
    exportDone:"Backup prepared.",importConfirm:"Import will replace the current atlas data. Continue?",importDone:"Data imported.",
    mapNoCountry:"There are no records for this country yet. Add the country or a city?",countryHas:"Objects in atlas:"
  }
};
const tr = key => words[language]?.[key] ?? words.ru[key] ?? key;
function nameOf(entity) { return getDisplayName(entity.names, atlas.preferences?.nameDisplay || "auto", language) || "—"; }
function norm(value) { return String(value || "").trim().toLocaleLowerCase().replace(/\s+/g," "); }
function entities(type) { return atlas.entities.filter(x => !type || x.type === type); }
function byId(id) { return atlas.entities.find(x => x.id === id); }
function childrenOf(id) { return atlas.entities.filter(x => x.parentId === id); }
function getAncestor(entity, type) {
  let current = entity;
  while (current) { if (current.type === type) return current; current = byId(current.parentId); }
  return null;
}
function findChild(parentId, type, name, countryCode = null) {
  return atlas.entities.find(x => x.type === type && x.parentId === parentId &&
    (norm(nameOf(x)) === norm(name) || x.names.aliases?.some(a => norm(a) === norm(name))) &&
    (!countryCode || !x.countryCode || x.countryCode === countryCode));
}
function ensureCountry(name, code) {
  const found = atlas.entities.find(x => x.type === "country" &&
    ((code && x.countryCode === code) || norm(nameOf(x)) === norm(name)));
  if (found) return found;
  const country = createEntity("country", { names:{local:name,international:name}, countryCode:code || null, status:"none" });
  atlas.entities.push(country); return country;
}
function ensureRegion(country, name, code) {
  if (!name) return null;
  let found = findChild(country.id,"region",name,code);
  if (!found) { found = createEntity("region",{names:{local:name,international:name},parentId:country.id,countryCode:code || country.countryCode}); atlas.entities.push(found); }
  return found;
}
function ensureCity(parent, name, code, coordinates = null, names = null) {
  if (!name) return null;
  let found = findChild(parent.id,"city",name,code);
  if (!found) { found = createEntity("city",{names:names || {local:name,international:name},parentId:parent.id,countryCode:code || parent.countryCode,coordinates}); atlas.entities.push(found); }
  else if (coordinates && !found.coordinates) found.coordinates = coordinates;
  return found;
}
function persist() { storage.save(atlas); render(); updateMapStyles(); }
function applyLanguage() {
  document.documentElement.lang = language;
  document.querySelectorAll("[data-i18n]").forEach(el => { const key = el.dataset.i18n; el.textContent = tr(key); });
  $("languageSelect").value = language;
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = tr(el.dataset.i18nPlaceholder); });
  $("entityType").options[0].text = language === "ru" ? "Страна" : "Country";
  $("entityType").options[1].text = language === "ru" ? "Регион / область" : "Region / state";
  $("entityType").options[2].text = language === "ru" ? "Город" : "City";
  $("entityType").options[3].text = language === "ru" ? "Место / достопримечательность" : "Place / landmark";
  $("entityStatus").options[0].text = tr("visited"); $("entityStatus").options[1].text = tr("wishlist"); $("entityStatus").options[2].text = tr("none");
  render();
}
function render() {
  const countries = entities("country").filter(c => c.status === "visited" || atlas.entities.some(x => x.id !== c.id && getAncestor(x,"country")?.id === c.id && x.status === "visited"));
  $("countryCount").textContent = new Set(countries.map(x=>x.id)).size;
  $("cityCount").textContent = entities("city").length;
  $("regionCount").textContent = entities("region").length;
  $("noteCount").textContent = atlas.entities.reduce((n,x)=>n+x.notes.length,0);
  const list = $("entityList");
  const query = norm($("entitySearch")?.value || "");
  const typeFilter = $("entityFilter")?.value || "all";
  const statusFilter = $("entityStatusFilter")?.value || "all";
  const all = atlas.entities.slice().sort((a,b) => {
    const order = {country:0,region:1,city:2,place:3};
    return order[a.type]-order[b.type] || nameOf(a).localeCompare(nameOf(b), language);
  });
  const filtered = all.filter(e => {
    if (typeFilter !== "all" && e.type !== typeFilter) return false;
    if (statusFilter !== "all" && e.status !== statusFilter) return false;
    if (!query) return true;
    const parent = byId(e.parentId), country = countryOf(e), region = getAncestor(e,"region");
    const searchable = [nameOf(e), e.names?.local, e.names?.international, ...(e.names?.aliases || []),
      parent && nameOf(parent), region && nameOf(region), country && nameOf(country),
      ...(e.notes || []).map(note => note.text)].filter(Boolean);
    return searchable.some(value => norm(value).includes(query));
  });
  $("entitySummary").textContent = atlas.entities.length
    ? `${tr("showing")} ${filtered.length} ${tr("of")} ${all.length}` : "";
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">'+(atlas.entities.length ? tr("noMatches") : tr("empty"))+'</div>';
    return;
  }
  const icons = {country:"◎",region:"⌁",city:"⌂",place:"✧"};
  list.innerHTML = filtered.map(e => {
    const parent = byId(e.parentId);
    const country = e.type === "country" ? null : countryOf(e);
    const detail = [parent && nameOf(parent), country && nameOf(country), e.visitDates?.[0]].filter(Boolean).join(" · ");
    return '<button type="button" class="entity-row" data-entity="'+e.id+'"><span class="entity-icon" aria-hidden="true">'+icons[e.type]+'</span><span class="entity-main"><strong>'+escapeHtml(nameOf(e))+'</strong><small>'+escapeHtml(tr(e.type+"Type"))+(detail ? " · "+escapeHtml(detail) : "")+'</small></span><span class="status status-'+escapeHtml(e.status)+'">'+escapeHtml(tr(e.status))+'</span></button>';
  }).join("");
  list.querySelectorAll("[data-entity]").forEach(row=>row.addEventListener("click",()=>openDetail(row.dataset.entity)));
}
function escapeHtml(value="") { return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function updateRequiredFields() {
  const type = $("entityType").value;
  const countryRequired = type !== "country" && type !== "region";
  $("countryName").required = countryRequired;
  $("countryLabel").classList.toggle("required-field", countryRequired);
  $("countryLabel").hidden = type === "country";
  $("regionLabel").hidden = type === "country" || type === "region";
  $("cityLabel").hidden = type !== "place";
  $("geoSearchBtn").hidden = type === "country";
  $("geoHint").hidden = type === "country";
  $("geoSearchBtn").textContent = type === "region"
    ? (language === "ru" ? "Найти регион и страну" : "Find region and country")
    : tr("findCity");
  $("geoHint").textContent = type === "region"
    ? (language === "ru" ? "Выберите найденный регион — страна заполнится автоматически." : "Select a region result — its country will be filled automatically.")
    : tr("geoHint");
  const labels = {
    country: language === "ru" ? "Название страны" : "Country name",
    region: language === "ru" ? "Название региона" : "Region name",
    city: language === "ru" ? "Город" : "City",
    place: language === "ru" ? "Название места" : "Place name"
  };
  $("nameText").textContent = labels[type];
  $("entityName").required = true;
}
function openEntityDialog(type="city", country=null) {
  $("entityForm").reset(); $("cityName").dataset.geo = ""; $("geoResults").hidden = true; $("geoResults").innerHTML = ""; $("formError").textContent = ""; $("duplicatePanel").hidden = true; pendingDuplicate = null;
  $("entityType").value = type; $("entityStatus").value = "visited"; updateRequiredFields();
  $("countryName").value = country?.name || ""; $("countryName").dataset.code = country?.code || "";
  $("entityName").value = ""; $("regionName").value = ""; $("cityName").value = "";
  $("dialogTitle").textContent = tr(type+"Type") + (language==="ru" ? " — новая запись" : " — new record");
  $("entityDialog").showModal(); $("entityName").focus();
}
function closeEntityDialog() { if ($("entityDialog").open) $("entityDialog").close("cancel"); $("entityForm").reset(); $("geoResults").hidden=true; $("duplicatePanel").hidden=true; pendingDuplicate=null; }
function namesMatch(entity, value) {
  const target = norm(value);
  if (!target) return false;
  const names = entity.names || {};
  return [names.local, names.international, ...(names.aliases || []), nameOf(entity)]
    .some(candidate => norm(candidate) === target);
}
function countryOf(entity) {
  return entity?.type === "country" ? entity : getAncestor(entity, "country");
}
function findExistingEntity(type, values, country, parent) {
  const candidates = (Array.isArray(values) ? values : [values]).filter(Boolean);
  return atlas.entities.find(entity => {
    if (entity.type !== type || !candidates.some(value => namesMatch(entity, value))) return false;
    if (type === "country") return true;
    if (type === "place") return entity.parentId === parent?.id;
    return countryOf(entity)?.id === country?.id;
  }) || null;
}
function showDuplicate(entity, details) {
  pendingDuplicate = { entity, ...details };
  $("duplicateTitle").textContent = nameOf(entity);
  $("duplicateMeta").textContent = [
    tr(entity.type + "Type"),
    countryOf(entity) && nameOf(countryOf(entity)),
    byId(entity.parentId) && nameOf(byId(entity.parentId))
  ].filter(Boolean).join(" · ");
  $("duplicatePanel").hidden = false;
  $("formError").textContent = "";
}
function mergeEntityNames(entity, selectedNames, fallbackName) {
  const current = entity.names || { local: "", international: "", aliases: [] };
  const incoming = selectedNames || {};
  const aliases = new Set([...(current.aliases || []), ...(incoming.aliases || [])].filter(Boolean));
  if (incoming.local && incoming.local !== current.local) aliases.add(incoming.local);
  if (incoming.international && incoming.international !== current.international) aliases.add(incoming.international);
  const local = current.local || incoming.local || fallbackName;
  entity.names = {
    local,
    international: current.international || incoming.international || "",
    aliases: [...aliases].filter(x => x !== local)
  };
}
function applyDuplicateUpdate() {
  if (!pendingDuplicate) return;
  const { entity, type, name, country, regionName, cityName, code, geoData, status, visitDate, note } = pendingDuplicate;
  try {
    if (!entity || !atlas.entities.some(item => item.id === entity.id)) {
      throw new Error("Запись для обновления не найдена в атласе.");
    }
    if (!Array.isArray(entity.visitDates)) entity.visitDates = [];
    if (!Array.isArray(entity.notes)) entity.notes = [];

    if (type === "region" && country) entity.parentId = country.id;
    if (type === "city" && country && regionName) {
      const region = ensureRegion(country, regionName, code);
      entity.parentId = region.id;
    }
    if (type === "place" && country && cityName) {
      const region = regionName ? ensureRegion(country, regionName, code) : null;
      const city = ensureCity(region || country, cityName, code, geoData?.coordinates || null, geoData?.names || null);
      entity.parentId = city?.id || (region || country).id;
    }
    mergeEntityNames(entity, type === "city" ? geoData?.names : null, name);
    if (code && !entity.countryCode) entity.countryCode = code;
    if (geoData?.coordinates) entity.coordinates = geoData.coordinates;
    if (visitDate && !entity.visitDates.includes(visitDate)) entity.visitDates.push(visitDate);
    entity.visitDates.sort();
    if (entity.status === "none" && status !== "none") entity.status = status;
    if (visitDate && entity.status === "none") entity.status = "visited";
    entity.updatedAt = new Date().toISOString();
    if (note && !entity.notes.some(item => norm(item.text) === norm(note))) {
      addNote(atlas, entity.id, note, visitDate || null);
    }

    const id = entity.id;
    persist();
    pendingDuplicate = null;
    $("duplicatePanel").hidden = true;
    closeEntityDialog();
    openDetail(id);
  } catch (error) {
    console.error("MY ATLAS duplicate update failed:", error);
    $("formError").textContent = language === "ru"
      ? "Не удалось обновить запись. Данные не закрыты — попробуйте ещё раз."
      : "Could not update the record. Your data is still here — please try again.";
  }
}
function saveEntity(event) {
  event.preventDefault();
  const type = $("entityType").value, name = $("entityName").value.trim();
  const geoData = (() => { try { return JSON.parse($("cityName").dataset.geo || "null"); } catch { return null; } })();
  const countryName = $("countryName").value.trim() || (type === "region" ? (geoData?.country || "") : "");
  const code = $("countryName").dataset.code || geoData?.countryCode || null;
  const regionName = $("regionName").value.trim();
  const cityName = type === "city" ? ($("cityName").value.trim() || name) : $("cityName").value.trim();
  if (!name) { $("formError").textContent = tr("enterName"); $("entityName").focus(); return; }
  if (type !== "country" && !countryName) {
    $("formError").textContent = type === "region"
      ? (language === "ru" ? "Найдите регион через поиск или укажите страну вручную." : "Search for the region or enter its country manually.")
      : tr("needCountry");
    $("countryName").focus(); return;
  }

  const country = type === "country" ? null : ensureCountry(countryName, code);
  let parent = country;
  if (type === "place" && cityName) {
    const region = regionName ? ensureRegion(country, regionName, code) : null;
    parent = ensureCity(region || country, cityName, code, geoData?.coordinates || null, geoData?.names || null);
  }
  const namesToMatch = [name, type === "city" ? cityName : null, geoData?.names?.local, geoData?.names?.international, ...(geoData?.names?.aliases || [])];
  const duplicate = findExistingEntity(type, namesToMatch, country, parent);
  if (duplicate) {
    showDuplicate(duplicate, {
      type, name, country, regionName, cityName, code, geoData,
      status: $("entityStatus").value,
      visitDate: $("visitDate").value || null,
      note: $("noteText").value.trim()
    });
    return;
  }

  if (type === "region") parent = country;
  if (type === "city") parent = regionName ? ensureRegion(country, regionName, code) : country;
  const entity = createEntity(type, {
    names: (type === "city" || type === "region") && geoData?.names
      ? geoData.names : { local: name, international: name },
    parentId: parent?.id || null,
    countryCode: code || country?.countryCode || null,
    coordinates: (type === "city" || type === "region") ? geoData?.coordinates || null : null,
    status: $("entityStatus").value,
    visitDate: $("visitDate").value || null,
    source: geoData?.provider || "manual"
  });
  atlas.entities.push(entity);
  const note = $("noteText").value.trim();
  if (note) addNote(atlas, entity.id, note, $("visitDate").value || null);
  $("duplicatePanel").hidden = true;
  persist();
  closeEntityDialog();
}
function deleteSelectedEntity() {
  const entity=byId(selectedEntityId); if(!entity)return;
  const descendants=atlas.entities.filter(item=>{let parent=item.parentId;while(parent){if(parent===entity.id)return true;parent=byId(parent)?.parentId||null;}return false;}).length;
  const message=language==="ru"?"Удалить «"+nameOf(entity)+"»"+(descendants?" и вложенные объекты ("+descendants+")":"")+"? Это действие нельзя отменить.":"Delete “"+nameOf(entity)+"”"+(descendants?" and "+descendants+" nested objects":"")+"? This cannot be undone.";
  if(!confirm(message))return;
  removeEntity(atlas,entity.id); selectedEntityId=null; closeTopDialog($("detailDialog")); if(regionLayer){regionLayer.clearLayers();regionBoundaryLoads.clear();} persist();
}
function openDetail(id) {
  const entity=byId(id); if(!entity) return;
  selectedEntityId=id;
  $("detailTitle").textContent=nameOf(entity);
  $("deleteEntityBtn").textContent=language==="ru"?"Удалить объект":"Delete object";
  const country=getAncestor(entity,"country"), parent=byId(entity.parentId);
  $("detailMeta").textContent=[tr(entity.type+"Type"),parent&&nameOf(parent),country&&nameOf(country),tr(entity.status)].filter(Boolean).join(" · ");
  $("detailStatus").value=entity.status || "none";
  renderNotes(); $("noteForm").hidden=true; $("detailDialog").showModal();
}
function renderNotes() {
  const entity=byId(selectedEntityId); if(!entity) return;
  const list=$("notesList");
  if(!entity.notes.length){list.innerHTML='<div class="empty-state">'+tr("emptyNotes")+'</div>';return;}
  list.innerHTML=entity.notes.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(n=>'<article class="note-card"><p>'+escapeHtml(n.text)+'</p><small>'+escapeHtml(n.eventDate || new Date(n.createdAt).toLocaleDateString(language==="ru"?"ru-RU":"en-GB"))+' · <button type="button" class="inline-delete" data-note-delete="'+n.id+'">'+tr("delete")+'</button></small></article>').join("");
  list.querySelectorAll("[data-note-delete]").forEach(btn=>btn.addEventListener("click",()=>{removeNote(atlas,selectedEntityId,btn.dataset.noteDelete);persist();renderNotes();}));
}
function closeTopDialog(dialog) { if(dialog.open) dialog.close("cancel"); }
function initMap() {
  if (!window.L) { $("map").textContent="Не удалось загрузить карту."; return; }
  map=L.map("map",{worldCopyJump:true,minZoom:2,scrollWheelZoom:false,preferCanvas:true}).setView([25,10],2);
  const mapRenderer=L.canvas({padding:0.5});
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
    attribution:"© OpenStreetMap contributors · Regional boundaries: geoBoundaries / Natural Earth",
    maxZoom:19
  }).addTo(map);
  countryLayer=L.geoJSON(null,{
    renderer:mapRenderer,
    smoothFactor:1.5,
    style:feature=>countryStyle(feature),
    onEachFeature:(feature,layer)=>layer.on("click",()=>countryClicked(feature))
  }).addTo(map);
  regionLayer=L.geoJSON(null,{
    renderer:mapRenderer,
    smoothFactor:1.5,
    style:feature=>regionStyle(feature),
    onEachFeature:(feature,layer)=>{
      const region=regionEntityForFeature(feature);
      if(region) layer.bindTooltip(nameOf(region));
      layer.on("click",()=>{
        let match=regionEntityForFeature(feature);
        if(match){openDetail(match.id);return;}
        const country=byId(feature.properties?._atlasCountryId);
        if(!country)return;
        const props=feature.properties||{};
        const canonical=String(props.shapeNameLocal||props.shapeName||props.NAME_1||props.name||props.NAME||"").trim();
        if(!canonical)return;
        const alternate=[props.shapeNameAlt,props.shapeNameEN,props.shapeNameRU,props.name_alt]
          .filter(Boolean).flatMap(value=>String(value).split("|")).map(value=>value.trim()).filter(value=>value&&value!==canonical);
        const local=String(props.shapeNameLocal||props.shapeNameRU||canonical).trim();
        const international=String(props.shapeNameEN||props.shapeName||props.NAME_1||canonical).trim();
        match=createEntity("region",{
          names:{local,international,aliases:[...new Set([canonical,...alternate])]},
          parentId:country.id,countryCode:country.countryCode,status:"visited",source:"geoBoundaries"
        });
        atlas.entities.push(match);
        layer.bindTooltip(nameOf(match));
        persist();
        openDetail(match.id);
      });
    }
  }).addTo(map);
  cityLayer=L.layerGroup().addTo(map);
  // Natural Earth 1:110m is deliberately simplified for a fast interactive world map.
  // Pin the source revision so map geometry cannot change unexpectedly between builds.
  fetch("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_110m_admin_0_countries.geojson",{cache:"force-cache"})
    .then(r=>{if(!r.ok)throw new Error("Country boundaries HTTP "+r.status);return r.json();})
    .then(data=>{
      countryFeatures=Array.isArray(data.features)?data.features:[];
      countryLayer.addData(data);
      updateMapStyles();
    })
    .catch(error=>{
      console.error("MY ATLAS country boundaries failed:",error);
      $("map").insertAdjacentHTML("beforeend",'<div class="map-load-error">Не удалось загрузить границы стран. Проверьте подключение.</div>');
    });
  updateCityMarkers();
}
function featureName(feature){
  const p=feature.properties||{};
  return p.name||p.ADMIN||p.admin||p.NAME||p.name_en||"";
}
function findCountryMapFeature(country){
  return countryFeatures.find(feature=>countryMatchesFeature(country,feature,language))||null;
}
function regionEntityForFeature(feature){
  const countryId=feature.properties?._atlasCountryId;
  return entities("region").find(region=>
    (!countryId||region.parentId===countryId)&&regionMatchesFeature(region,feature)
  )||null;
}
function countryStyle(feature){
  const country=entities("country").find(item=>countryMatchesFeature(item,feature,language));
  const hasVisitedChild=country&&atlas.entities.some(child=>
    child.id!==country.id&&getAncestor(child,"country")?.id===country.id&&child.status==="visited"
  );
  const fullyVisited=!!country&&country.status==="visited";
  return {
    color:"#c8d2cc", weight:.7,
    fillColor:fullyVisited?"#668a78":hasVisitedChild?"#d8e4dc":"#e7ede8",
    fillOpacity:1
  };
}
function regionStyle(feature){
  const region=regionEntityForFeature(feature);
  const hasVisitedChild=region&&atlas.entities.some(child=>
    child.id!==region.id&&getAncestor(child,"region")?.id===region.id&&child.status==="visited"
  );
  const visited=!!region&&(region.status==="visited"||hasVisitedChild);
  return {
    color:"#aebbb2",weight:.65,
    fillColor:visited?"#668a78":"#e7ede8",
    fillOpacity:visited?.82:0
  };
}
async function fetchRegionBoundaries(iso3){
  if(!iso3) throw new Error("Country ISO-3 code is missing");
  // Open boundaries are preferred; humanitarian boundaries are a fallback for
  // countries whose ADM1 dataset is not published in the open collection.
  for(const collectionName of ["gbOpen","gbHumanitarian"]){
    const metadataResponse=await fetch(`https://www.geoboundaries.org/api/current/${collectionName}/${encodeURIComponent(iso3)}/ADM1/`);
    if(metadataResponse.status===404) continue;
    if(!metadataResponse.ok) throw new Error("geoBoundaries metadata HTTP "+metadataResponse.status);
    const metadata=await metadataResponse.json();
    const geometryUrl=metadata.simplifiedGeometryGeoJSON||metadata.gjDownloadURL;
    if(!geometryUrl) continue;
    const geometryResponse=await fetch(geometryUrl);
    if(!geometryResponse.ok) throw new Error("Regional boundaries HTTP "+geometryResponse.status);
    const collection=await geometryResponse.json();
    if(!Array.isArray(collection.features)) throw new Error("Invalid regional boundary data");
    if(collection.features.length) return collection;
  }
  console.info("MY ATLAS: no ADM1 boundary dataset available for",iso3);
  return {type:"FeatureCollection",features:[]};
}
function loadRegionBoundariesForSavedRegions(){
  if(!regionLayer||!countryFeatures.length)return;
  // Load ADM1 for every country in the user's atlas, before a region exists.
  // This enables map-first region selection instead of requiring manual region creation.
  const countryIds=[...new Set(entities("country").map(country=>country.id))];
  countryIds.forEach(countryId=>{
    if(regionBoundaryLoads.has(countryId))return;
    const country=byId(countryId);
    const countryFeature=country&&findCountryMapFeature(country);
    if(!countryFeature)return;
    const props=countryFeature.properties||{};
    const iso2=countryIso2FromFeature(countryFeature);
    const iso3=countryIso3FromFeature(countryFeature);
    const request=iso2==="RU"
      ? fetch("./data/russia-admin1.geojson").then(response=>{if(!response.ok)throw new Error("Russia regional data HTTP "+response.status);return response.json();})
      : fetchRegionBoundaries(iso3);
    const pending=request.then(collection=>{
      collection.features.forEach(feature=>{
        feature.properties={...(feature.properties||{}),_atlasCountryId:countryId};
      });
      if(collection.features.length)regionLayer.addData(collection);
      regionLayer.setStyle(regionStyle);
    }).catch(error=>{
      regionBoundaryLoads.delete(countryId);
      console.warn("MY ATLAS regional boundaries unavailable:",country.name||countryId,error);
    });
    regionBoundaryLoads.set(countryId,pending);
  });
}
function updateMapStyles(){
  if(countryLayer)countryLayer.setStyle(countryStyle);
  if(regionLayer){
    regionLayer.setStyle(regionStyle);
    loadRegionBoundariesForSavedRegions();
  }
  updateCityMarkers();
}
function updateCityMarkers(){
  if(!cityLayer)return;cityLayer.clearLayers();
  entities("city").filter(x=>x.coordinates).forEach(city=>L.circleMarker([city.coordinates.lat,city.coordinates.lon],{radius:5,color:"#fff",weight:1.5,fillColor:"#385b4c",fillOpacity:1}).bindTooltip(nameOf(city)).addTo(cityLayer));
}
function countryClicked(feature) {
  const name=featureName(feature);
  const existing=atlas.entities.find(entity=>entity.type==="country"&&countryMatchesFeature(entity,feature,language));
  if(existing){openDetail(existing.id);return;}
  const props=feature.properties||{};
  const code=countryIso2FromFeature(feature);
  openEntityDialog("country",{name,code});
  $("entityStatus").value="none";
  $("entityName").value=name;
}
$("addBtn").addEventListener("click",()=>openEntityDialog("city"));
$("closeEntityDialog").addEventListener("click",closeEntityDialog);
$("cancelEntityDialog").addEventListener("click",closeEntityDialog);
$("entityDialog").addEventListener("cancel",()=>{$("entityForm").reset();$("geoResults").hidden=true;});
$("entityDialog").addEventListener("click",e=>{if(e.target===$("entityDialog"))closeEntityDialog();});
$("entityForm").addEventListener("submit",saveEntity);
$("updateDuplicateBtn").addEventListener("click",applyDuplicateUpdate);
$("openDuplicateBtn").addEventListener("click",()=>{if(!pendingDuplicate)return;const id=pendingDuplicate.entity.id;pendingDuplicate=null;$("duplicatePanel").hidden=true;closeEntityDialog();openDetail(id);});
$("cancelDuplicateBtn").addEventListener("click",()=>{pendingDuplicate=null;$("duplicatePanel").hidden=true;});
$("closeDetailDialog").addEventListener("click",()=>closeTopDialog($("detailDialog")));
$("deleteEntityBtn").addEventListener("click",deleteSelectedEntity);
$("entitySearch").addEventListener("input",render);
$("entityFilter").addEventListener("change",render);
$("entityStatusFilter").addEventListener("change",render);
$("detailStatus").addEventListener("change",e=>{
  const entity=byId(selectedEntityId); if(!entity)return;
  entity.status=e.target.value; entity.updatedAt=new Date().toISOString();
  persist();
  const country=getAncestor(entity,"country"), parent=byId(entity.parentId);
  $("detailMeta").textContent=[tr(entity.type+"Type"),parent&&nameOf(parent),country&&nameOf(country),tr(entity.status)].filter(Boolean).join(" · ");
});
$("detailDialog").addEventListener("cancel",()=>{$("noteForm").reset();$("noteForm").hidden=true;});
$("detailDialog").addEventListener("click",e=>{if(e.target===$("detailDialog"))closeTopDialog($("detailDialog"));});
$("addNoteBtn").addEventListener("click",()=>{$("noteForm").hidden=false;$("newNoteText").focus();});
$("cancelNoteBtn").addEventListener("click",()=>{$("noteForm").reset();$("noteForm").hidden=true;});
$("noteForm").addEventListener("submit",e=>{e.preventDefault();const text=$("newNoteText").value.trim();if(!text||!selectedEntityId)return;addNote(atlas,selectedEntityId,text,$("newNoteDate").value||null);persist();renderNotes();$("noteForm").reset();$("noteForm").hidden=true;});
$("geoSearchBtn").addEventListener("click", async () => {
  const type = $("entityType").value;
  const query = type === "region" || type === "city" ? $("entityName").value.trim() : $("cityName").value.trim();
  const code = $("countryName").dataset.code || "";
  if (query.length < 2) {
    $("formError").textContent = type === "region"
      ? (language === "ru" ? "Введите название региона." : "Enter a region name.")
      : tr("enterCity");
    return;
  }
  $("formError").textContent = "";
  $("geoResults").hidden = false;
  $("geoResults").textContent = language === "ru" ? "Ищем варианты…" : "Searching…";
  try {
    const results = type === "region"
      ? await geo.searchRegion({ query, countryCode: code })
      : await geo.searchCity({ query, countryCode: code });
    const box = $("geoResults"); box.innerHTML = "";
    if (!results.length) { box.textContent = tr("noResults"); return; }
    const heading = document.createElement("p");
    heading.className = "hint"; heading.textContent = tr("chooseResult"); box.append(heading);
    results.forEach(result => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "geo-result";
      const title = type === "region" ? (result.region || result.names.local || result.displayName) : (result.city || result.names.local || result.displayName);
      btn.textContent = title;
      const small = document.createElement("small");
      small.textContent = [result.region, result.country, result.displayName].filter(Boolean).join(" · ");
      btn.append(small);
      btn.addEventListener("click", () => {
        if (type === "region") {
          $("entityName").value = result.region || result.names.local;
          $("countryName").value = result.country || "";
          $("countryName").dataset.code = result.countryCode || "";
          $("cityName").dataset.geo = JSON.stringify({
            coordinates: result.coordinates, names: result.names,
            provider: result.provider, country: result.country, countryCode: result.countryCode
          });
        } else {
          if (type === "city") $("entityName").value = result.city || result.names.local;
          else $("cityName").value = result.city || result.names.local;
          $("regionName").value = result.region || "";
          $("countryName").value = result.country || $("countryName").value;
          $("countryName").dataset.code = result.countryCode || code;
          const chosen = toCityEntityFields(result);
          $("cityName").dataset.geo = JSON.stringify({
            coordinates: chosen.coordinates, names: chosen.names, provider: chosen.source
          });
        }
        $("geoResults").hidden = true;
      });
      box.append(btn);
    });
  } catch (error) { $("geoResults").textContent = error.message || tr("searchError"); }
});
$("languageSelect").addEventListener("change",e=>{language=getLanguage(e.target.value);atlas.preferences.interfaceLanguage=language;storage.save(atlas);applyLanguage();});
$("exportBtn").addEventListener("click",()=>{
  const blob=new Blob([exportAtlas(atlas)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="my-atlas-backup-v04.json";a.click();URL.revokeObjectURL(url);
});
$("importBtn").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{if(!confirm(tr("importConfirm")))return;atlas=importAtlas(await file.text());atlas.preferences.interfaceLanguage=language;storage.save(atlas);render();updateMapStyles();alert(tr("importDone"));}
  catch(error){alert((language==="ru"?"Не удалось импортировать файл: ":"Import failed: ")+error.message);}
  finally{e.target.value="";}
});
applyLanguage();updateRequiredFields();initMap();
