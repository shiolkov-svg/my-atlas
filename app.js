const STORAGE_KEY = 'my-atlas-data-v02';
const emptyData = () => ({ visitedCountries: [], places: [] });
let data = loadData();
let selectedCountry = null;
let selectedAdminLevel = 1;
let countryLayer = null;
let regionLayer = null;
let regionRequestToken = 0;
let selectedCountryGeo = null;
let citySearchTimer = null;
let citySearchController = null;
let currentCityResults = [];
let visitedMarkersLayer = null;
let editingPlaceId = null;
let countryFeatures = [];
const visitedRegionLayers = new Map();
let regionRefreshVersion = 0;
let resolvedVisitedRegions = new Set();
let resolvedRegionNames = new Set();

const countryDialog = document.getElementById('countryDialog');
const placeDialog = document.getElementById('placeDialog');
const $ = id => document.getElementById(id);

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { ...emptyData(), ...saved, places: Array.isArray(saved.places) ? saved.places : [] };
  } catch {
    return emptyData();
  }
}
function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  render();
  refreshVisitedRegions();
  // Leaflet GeoJSON.setStyle expects a style object, not a callback.
  // Re-evaluate each feature so saved visits immediately update its fill.
  if (countryLayer) countryLayer.eachLayer(layer => layer.setStyle(styleCountry(layer.feature)));
  if (regionLayer) regionLayer.eachLayer(layer => layer.setStyle(styleRegion(layer.feature)));
}
function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function countryName(feature) {
  const p = feature.properties || {};
  return p.ADMIN || p.name || p.NAME || 'Неизвестная страна';
}
function countryCode(feature) {
  const p = feature.properties || {};
  return window.MyAtlasGeo.getCountryISO3(p) || countryName(feature);
}
function norm(s) {
  return String(s || '').trim().toLocaleLowerCase('ru').replace(/\s+/g, ' ');
}
function belongsToCountry(place, country) {
  const code = String(place.countryCode || '').trim().toUpperCase();
  if (code && (code === String(country.code).toUpperCase() || (country.iso2 && code === country.iso2.toUpperCase()))) return true;
  const name = norm(place.country);
  return !!name && name === norm(country.name);
}
function regionHasRecords(feature, country) {
  const name = window.MyAtlasGeo ? window.MyAtlasGeo.getRegionName(feature) : '';
  const level = feature.properties.__myAtlasLevel || 'ADM1';
  return data.places.some(p => {
    if (!belongsToCountry(p, country)) return false;
    if (p.type === 'region') return (p.adminLevel || 'ADM1') === level && norm(p.name) === norm(name);
    if ((p.type !== 'city' && p.type !== 'place') || level !== 'ADM1') return false;
    if (p.latitude !== null && p.latitude !== undefined && p.longitude !== null && p.longitude !== undefined) {
      if (window.MyAtlasGeo.featureContainsPoint(feature, p.longitude, p.latitude)) return true;
    }
    return !!(p.region && norm(p.region) === norm(name));
  });
}

// Persistent overlays are rebuilt for every administrative level represented
// by saved region records. City/place coordinates continue to resolve to ADM1.
async function refreshVisitedRegions() {
  const version = ++regionRefreshVersion;
  for (const layer of visitedRegionLayers.values()) map.removeLayer(layer);
  visitedRegionLayers.clear();
  resolvedVisitedRegions = new Set();
  resolvedRegionNames = new Set();
  renderPassportCounts();

  const needed = new Map();
  for (const place of data.places) {
    if (!['city', 'place', 'region'].includes(place.type)) continue;
    let code = String(place.countryCode || '').trim().toUpperCase();
    let country = code ? {name:place.country || code, code} : null;
    if (!/^[A-Z]{3}$/.test(code)) {
      const feature = countryFeatures.find(f => norm(countryName(f)) === norm(place.country));
      if (!feature) continue;
      code = countryCode(feature);
      country = {name:countryName(feature), code, iso2:window.MyAtlasGeo.getCountryISO2(feature.properties || {})};
    }
    if (!country || !/^[A-Z]{3}$/.test(code)) continue;

    const level = place.type === 'region' && /^ADM[123]$/.test(place.adminLevel || '')
      ? place.adminLevel
      : 'ADM1';
    const key = code + '|' + level;
    if (!needed.has(key)) needed.set(key, {code, country, level});
  }

  await Promise.all(Array.from(needed.values(), async ({code, country, level}) => {
    try {
      const geo = await window.MyAtlasGeo.loadAdminLevel(code, level);
      if (version !== regionRefreshVersion) return;
      const matches = geo.features.filter(feature => regionHasRecords(feature, country));
      for (const feature of matches) {
        const props = feature.properties || {};
        const name = window.MyAtlasGeo.getRegionName(feature);
        resolvedVisitedRegions.add(code + '|' + (props.__myAtlasCode || name));
        resolvedRegionNames.add(code + '|' + (props.__myAtlasLevel || level) + '|' + norm(name));
      }
      if (matches.length) {
        const layer = L.geoJSON({type:'FeatureCollection', features:matches}, {
          interactive:false,
          style:{color:'#547765', weight:1, fillColor:'#4f8068', fillOpacity:.78}
        }).addTo(map);
        visitedRegionLayers.set(code + '|' + level, layer);
        if (visitedMarkersLayer) visitedMarkersLayer.eachLayer(marker => marker.bringToFront && marker.bringToFront());
      }
      renderPassportCounts();
    } catch (error) {
      if (version !== regionRefreshVersion) return;
      console.warn(level + ' unavailable:', code, error);
      const hint = document.querySelector('.map-hint');
      if (hint) hint.textContent = 'Не удалось загрузить границы ' + level + ' для ' + country.name + ': ' + error.message;
    }
  }));
}
function styleRegion(feature) {
  const visited = selectedCountry && regionHasRecords(feature, selectedCountry);
  return { color:'#547765', weight:1, fillColor:visited ? '#4f8068' : '#dce9e1', fillOpacity:visited ? .88 : .48 };
}
function openRegion(feature) {
  if (!selectedCountry) return;
  const name = window.MyAtlasGeo.getRegionName(feature);
  const adminLevel = feature.properties.__myAtlasLevel || 'ADM1';
  $('placeForm').reset();
  $('placeType').value = 'region';
  $('placeDialogTitle').textContent = 'Добавить регион';
  $('placeName').value = name;
  $('placeName').placeholder = 'Название региона';
  $('placeCountry').value = selectedCountry.name;
  $('placeCountryCode').value = selectedCountry.code;
  $('placeAdminLevel').value = adminLevel;
  placeDialog.showModal();
}
async function showCountryRegions(country, level = selectedAdminLevel) {
  const token = ++regionRequestToken;
  selectedAdminLevel = level;
  selectedCountryGeo = null;
  if (regionLayer) { map.removeLayer(regionLayer); regionLayer = null; }
  const hint = document.querySelector('.map-hint');
  hint.textContent = 'Загружаем административные регионы…';
  try {
    const geo = await window.MyAtlasGeo.loadAdminLevel(country.code, 'ADM' + level);
    if (token !== regionRequestToken || !selectedCountry || selectedCountry.code !== country.code) return;
    selectedCountryGeo = geo;
    const sourceMeta = geo.features[0] && geo.features[0].properties || {};
    $('countryGeoInfo').textContent = [sourceMeta.__myAtlasSource, sourceMeta.__myAtlasLicense, sourceMeta.__myAtlasYear].filter(Boolean).join(' · ') || 'Источник: geoBoundaries';
    regionLayer = L.geoJSON(geo, {
      style: styleRegion,
      onEachFeature: (feature, layer) => layer.on({
        mouseover: e => e.target.setStyle({ weight:2, color:'#315b47', fillOpacity:.9 }),
        mouseout: e => e.target.setStyle(styleRegion(feature)), // preserve live visit highlighting after hover
        click: () => openRegion(feature)
      })
    }).addTo(map);
    hint.textContent = 'Загружены административные единицы уровня ' + level + '. Нажмите на объект, чтобы добавить посещение.';
  } catch (error) {
    if (token === regionRequestToken) {
      selectedCountryGeo = null;
      $('countryGeoInfo').textContent = 'Источник границ недоступен для выбранного уровня.';
      hint.textContent = 'Регионы этой страны пока не удалось загрузить: ' + error.message;
    }
  }
}
async function searchCities(query) {
  const country = selectedCountry;
  const resultsNode = $('citySearchResults');
  if (!country || !country.iso2) {
    resultsNode.textContent = 'Для этой территории нет кода ISO-2, необходимого для поиска.';
    return;
  }
  if (citySearchController) citySearchController.abort();
  const controller = new AbortController();
  citySearchController = controller;
  const params = new URLSearchParams({ q:query, limit:'8', countrycode:country.iso2.toUpperCase() });
  params.append('layer', 'city');
  params.append('layer', 'locality');
  resultsNode.textContent = 'Ищем города…';
  try {
    const response = await fetch('https://photon.komoot.io/api/?' + params.toString(), { signal:controller.signal });
    if (!response.ok) throw new Error('Сервис поиска ответил кодом ' + response.status);
    const geo = await response.json();
    if (selectedCountry !== country) return;
    let countryGeo = selectedCountryGeo;
    if (!countryGeo) {
      try { countryGeo = await window.MyAtlasGeo.loadAdminLevel(country.code, 'ADM' + selectedAdminLevel); } catch (_) { countryGeo = null; }
      if (selectedCountry !== country) return;
      selectedCountryGeo = countryGeo;
    }
    if (controller.signal.aborted || selectedCountry !== country) return;
    currentCityResults = (geo.features || []).filter(feature =>
      feature && feature.geometry && feature.geometry.type === 'Point' &&
      Array.isArray(feature.geometry.coordinates) && feature.properties && feature.properties.name
    ).map(feature => {
      const [lon, lat] = feature.geometry.coordinates;
      const matches = countryGeo ? window.MyAtlasGeo.findRegionsAt(countryGeo, lon, lat) : [];
      return {
        name: feature.properties.name,
        state: feature.properties.state || feature.properties.county || '',
        country: feature.properties.country || country.name,
        longitude: lon,
        latitude: lat,
        region: matches.length === 1 ? window.MyAtlasGeo.getRegionName(matches[0]) : '',
        regionMatchCount: matches.length
      };
    });
    resultsNode.innerHTML = currentCityResults.length
      ? currentCityResults.map((item, index) =>
          '<button type="button" class="city-result" data-city-index="' + index + '">' +
          '<strong>' + esc(item.name) + '</strong><small>' +
          esc(item.region || item.state || (item.regionMatchCount > 1 ? 'Несколько границ' : 'Регион не определён')) +
          '</small></button>'
        ).join('')
      : '<div class="empty-state compact">Ничего не найдено. Попробуйте другое написание.</div>';
  } catch (error) {
    if (error.name === 'AbortError') return;
    resultsNode.textContent = 'Не удалось выполнить поиск: ' + error.message;
  }
}
function chooseCityResult(index) {
  const item = currentCityResults[index];
  if (!item || !selectedCountry) return;
  editingPlaceId = null;
  $('placeForm').reset();
  $('placeType').value = 'city';
  $('placeDialogTitle').textContent = 'Добавить город';
  $('placeName').placeholder = 'Название города';
  $('placeName').value = item.name;
  $('placeCountry').value = selectedCountry.name;
  $('placeCountryCode').value = selectedCountry.code;
  $('placeRegion').value = item.region || item.state;
  $('placeAdminLevel').value = 'ADM' + selectedAdminLevel;
  $('placeCity').value = '';
  $('placeLatitude').value = item.latitude;
  $('placeLongitude').value = item.longitude;
  placeDialog.showModal();
}

function countryHasRecords(feature) {
  const country = { name: countryName(feature), code: countryCode(feature), iso2: window.MyAtlasGeo.getCountryISO2(feature.properties || {}) };
  // A city, region or place record does not mean the whole country was visited.
  // Country fill is reserved for an explicit user action in the country dialog.
  return data.visitedCountries.some(entry => {
    const code = typeof entry === 'string' ? entry : entry && entry.code;
    const name = typeof entry === 'object' && entry ? entry.name : '';
    return (code && [country.code, country.iso2].some(value => value && String(value).toUpperCase() === String(code).toUpperCase())) ||
      (name && norm(name) === norm(country.name));
  });
}
function styleCountry(feature) {
  const hasRecords = countryHasRecords(feature);
  return { color:'#c8d2cc', weight:.65, fillColor:hasRecords ? '#b5d0bf' : '#e8eeea', fillOpacity:1 };
}
function uniqueBy(items, keyFn) {
  const seen = new Set();
  return items.filter(item => {
    const key = keyFn(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function getCityEntries() {
  const entries = data.places.filter(p => p.type === 'city' && p.name);
  return uniqueBy(entries, p => `${norm(p.country)}|${norm(p.name)}`);
}
function getRegionEntries() {
  const entries = data.places.filter(p => p.type === 'region' && p.name);
  return uniqueBy(entries, p => `${norm(p.country)}|${p.adminLevel || 'ADM1'}|${norm(p.name)}`);
}
function renderVisitedMarkers() {
  if (visitedMarkersLayer) { map.removeLayer(visitedMarkersLayer); visitedMarkersLayer = null; }
  const located = data.places.filter(place =>
    place.latitude !== null && place.latitude !== undefined &&
    place.longitude !== null && place.longitude !== undefined &&
    Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude)) &&
    Number(place.latitude) >= -90 && Number(place.latitude) <= 90 &&
    Number(place.longitude) >= -180 && Number(place.longitude) <= 180
  );
  if (!located.length) return;
  visitedMarkersLayer = L.layerGroup(located.map(place =>
    L.circleMarker([Number(place.latitude), Number(place.longitude)], {
      radius:7, color:'#ffffff', weight:2, fillColor:'#3d6e54', fillOpacity:.98,
      className:'visited-place-marker'
    }).bindPopup('<strong>' + esc(place.name) + '</strong>' +
      (place.city || place.region || place.country ? '<br><small>' +
        esc([place.city, place.region, place.country].filter(Boolean).join(' · ')) +
        '</small>' : ''))
  )).addTo(map);
}

const passportTitles = ['Новичок','Исследователь','Путешественник','Опытный','Странник','Покоритель','Эксперт','Легенда'];
const passportThresholds = {
  countries:[1,5,10,20,35,50,100,150],
  cities:[2,10,25,50,100,200,500,1000],
  regions:[1,10,25,50,100,150,300,500]
};
function passportProgress(count, thresholds) {
  let level = -1;
  thresholds.forEach((threshold, i) => { if (count >= threshold) level = i; });
  const next = thresholds[level + 1];
  const base = level < 0 ? 0 : thresholds[level];
  return {level, next, percent: next === undefined ? 100 : Math.round(100 * (count - base) / (next - base))};
}
function renderPassportCounts() {
  const countries = new Set();
  for (const entry of data.visitedCountries) {
    const code = typeof entry === 'string' ? entry : entry && entry.code;
    const name = typeof entry === 'object' && entry ? entry.name : '';
    const feature = countryFeatures.find(f => {
      const featureCode = countryCode(f);
      const featureISO2 = window.MyAtlasGeo.getCountryISO2(f.properties || {});
      return (code && [featureCode, featureISO2].some(value => value && String(value).toUpperCase() === String(code).toUpperCase())) ||
        (name && norm(name) === norm(countryName(f)));
    });
    const key = feature ? countryCode(feature) : String(code || name || '').trim().toUpperCase();
    if (key) countries.add(key);
  }
  const regions = new Set(resolvedVisitedRegions);
  for (const p of getRegionEntries()) {
    if (!p.countryCode && !p.country) continue;
    const code = canonicalCountry(p), level = p.adminLevel || 'ADM1';
    const key = code + '|' + level + '|' + norm(p.name);
    if (!resolvedRegionNames.has(key)) regions.add('manual|' + key);
  }
  renderPassport({countries:countries.size, cities:getCityEntries().length, regions:regions.size});
}
function renderPassport(counts) {
  const target = $('passportLevels');
  if (!target) return;
  target.innerHTML = [['Страны','countries'],['Города','cities'],['Регионы','regions']].map(([label,key]) => {
    const count = counts[key], p = passportProgress(count, passportThresholds[key]);
    const title = p.level < 0 ? 'Без уровня' : passportTitles[p.level];
    const hint = p.next === undefined ? 'Максимальный уровень' : 'До следующего уровня: ' + (p.next - count);
    return `<div class="passport-item"><div class="passport-head"><strong>${label}</strong><span>${count}${p.next === undefined ? '' : ' / ' + p.next}</span></div><div class="passport-title">${title} · ${p.level < 0 ? 'Старт' : 'Уровень ' + (p.level + 1)}</div><div class="passport-track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.percent}"><div style="width:${p.percent}%"></div></div><small>${hint}</small></div>`;
  }).join('');
}
function render() {
  const countries = new Set(data.visitedCountries.map(entry => {
    const code = typeof entry === 'string' ? entry : entry && entry.code;
    const name = typeof entry === 'object' && entry ? entry.name : '';
    return String(code || name || '').trim().toUpperCase();
  }).filter(Boolean));
  const cities = getCityEntries();
  const regions = getRegionEntries();
  $('countryCount').textContent = countries.size;
  $('cityCount').textContent = cities.length;
  $('regionCount').textContent = regions.length;
  renderPassportCounts();
  $('placeCount').textContent = data.places.filter(p => p.type === 'place').length;
  renderVisitedMarkers();

  const cityList = $('visitedCitiesList');
  cityList.innerHTML = cities.length
    ? cities.slice().sort((a,b) => a.name.localeCompare(b.name, 'ru')).map(p =>
        `<span class="city-chip">${esc(p.name)}${p.country ? `<small>${esc(p.country)}</small>` : ''}</span>`
      ).join('')
    : '<div class="empty-state compact">Города появятся здесь после добавления.</div>';

  const list = $('placesList');
  if (!data.places.length) {
    list.innerHTML = '<div class="empty-state">Пока здесь пусто.<br>Выберите страну на карте или добавьте первую запись.</div>';
    return;
  }
  const typeNames = { city:'Город', region:'Регион', place:'Место' };
  list.innerHTML = data.places.slice().reverse().map(p =>
    `<div class="place-item">
      <div class="place-main">
        <div class="place-name">${esc(p.name)}</div>
        <div class="place-meta">${[p.city, p.region, p.country, p.date].filter(Boolean).map(esc).join(' · ') || 'Без дополнительных данных'}${p.note ? `<br>${esc(p.note)}` : ''}</div>
      </div>
      <span class="place-tag">${typeNames[p.type] || 'Место'}</span>
      <button class="secondary-btn" data-edit="${esc(p.id)}" aria-label="Редактировать запись">Изменить</button>
      <button class="delete-place" data-delete="${esc(p.id)}" aria-label="Удалить запись">×</button>
    </div>`
  ).join('');
  list.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => editPlace(btn.dataset.edit)));
  list.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', () => {
    if (!confirm('Удалить эту запись из атласа?')) return;
    data.places = data.places.filter(p => p.id !== btn.dataset.delete);
    saveData();
    if (selectedCountry) renderCountryDialog();
  }));
}
function renderCountryDialog() {
  if (!selectedCountry) return;
  const visited = data.visitedCountries.some(c => (typeof c === 'string' ? c : c.code) === selectedCountry.code);
  $('toggleCountryVisited').textContent = visited ? 'Снять отметку страны' : 'Отметить страну посещённой';
  const records = data.places.filter(p => belongsToCountry(p, selectedCountry));
  $('countryStatus').textContent = records.length
    ? `В атласе ${records.length} ${records.length === 1 ? 'запись' : 'записей'} о посещённых местах.`
    : 'Пока нет записей. Добавление города, региона или места не отмечает всю страну — для этого используйте кнопку выше.';
  const list = $('countryPlacesList');
  if (!records.length) {
    list.innerHTML = '<div class="empty-state compact">Здесь пока нет городов и мест.</div>';
    return;
  }
  const typeNames = { city:'Город', region:'Регион', place:'Место' };
  list.innerHTML = records.map(p =>
    `<div class="country-place-row"><div><strong>${esc(p.name)}</strong><small>${p.type === 'region' ? 'Уровень ' + (p.adminLevel || 'ADM1') : (typeNames[p.type] || 'Место')}${p.region ? ' · ' + esc(p.region) : ''}${p.date ? ' · ' + esc(p.date) : ''}</small></div></div>`
  ).join('');
}
function openCountry(feature) {
  selectedCountry = { name: countryName(feature), code: countryCode(feature), iso2: window.MyAtlasGeo.getCountryISO2(feature.properties || {}) };
  selectedAdminLevel = 1;
  document.querySelectorAll('[data-admin-level]').forEach(button => button.classList.toggle('active', Number(button.dataset.adminLevel) === 1));
  $('citySearchInput').value = '';
  $('citySearchResults').textContent = '';
  currentCityResults = [];
  $('countryTitle').textContent = selectedCountry.name;
  $('countryGeoInfo').textContent = 'Загружаем сведения об источнике границ…';
  renderCountryDialog();
  countryDialog.showModal();
  showCountryRegions(selectedCountry, 1);
}
function openPlaceDialog(type = 'place', fromCountry = false) {
  editingPlaceId = null;
  $('placeForm').reset();
  document.querySelectorAll('.geo-suggestions').forEach(node => node.replaceChildren());
  $('placeType').value = type;
  $('placeAdminLevel').value = 'ADM' + (type === 'region' ? selectedAdminLevel : 1);
  $('placeDialogTitle').textContent = type === 'city' ? 'Добавить город' : type === 'region' ? 'Добавить регион' : 'Добавить место';
  $('placeName').placeholder = type === 'city' ? 'Например, Стамбул' : type === 'region' ? 'Например, Анталья' : 'Например, Старый город';
  if (fromCountry && selectedCountry) {
    $('placeCountry').value = selectedCountry.name;
    $('placeCountryCode').value = selectedCountry.code;
  }
  placeDialog.showModal();
}

const autocompleteState = new Map();
function attachGeoAutocomplete(inputId, kind) {
  const input = $(inputId);
  const results = $(inputId + 'Suggestions');
  if (!input || !results) return;
  let timer = null;
  let controller = null;
  let items = [];
  input.addEventListener('input', () => {
    clearTimeout(timer);
    if (controller) controller.abort();
    const query = input.value.trim();
    if (inputId === 'placeCountry') $('placeCountryCode').value = '';
    if (inputId === 'placeName' || inputId === 'placeCity') {
      $('placeLatitude').value = ''; $('placeLongitude').value = '';
    }
    results.innerHTML = '';
    if (query.length < 2 || (inputId === 'placeName' && $('placeType').value === 'region')) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      const params = new URLSearchParams({ q:query, limit:'6' });
      if (kind === 'city') {
        if (selectedCountry && selectedCountry.iso2) params.set('countrycode', selectedCountry.iso2.toLowerCase());
        params.append('layer', 'city');
        params.append('layer', 'locality');
      } else if (kind === 'region') {
        params.append('layer', 'state');
      } else {
        params.append('layer', 'country');
      }
      try {
        const response = await fetch('https://photon.komoot.io/api/?' + params.toString(), { signal:controller.signal });
        if (!response.ok) throw new Error('Поиск временно недоступен');
        const geo = await response.json();
        items = (geo.features || []).filter(f => f && f.geometry && f.geometry.type === 'Point' && f.properties && f.properties.name)
          .map(f => ({ name:f.properties.name, country:f.properties.country || '', state:f.properties.state || f.properties.county || '', countrycode:f.properties.countrycode || '', coordinates:f.geometry.coordinates }));
        results.innerHTML = items.length ? items.map((item,index) =>
          '<button type="button" class="geo-suggestion" data-geo-index="' + index + '">' +
          '<strong>' + esc(item.name) + '</strong><small>' +
          esc([item.state,item.country].filter(Boolean).join(' · ') || (kind === 'country' ? 'Страна' : '')) +
          '</small></button>'
        ).join('') : '<div class="geo-suggestion-empty">Нет совпадений</div>';
      } catch (error) {
        if (error.name !== 'AbortError') results.textContent = 'Подсказки временно недоступны';
      }
    }, 300);
  });
  results.addEventListener('click', event => {
    const button = event.target.closest('[data-geo-index]');
    if (!button) return;
    const item = items[Number(button.dataset.geoIndex)];
    if (!item) return;
    if (kind === 'country') {
      $('placeCountry').value = item.name;
      $('placeCountryCode').value = item.countrycode || '';
    } else if (kind === 'region') {
      $('placeRegion').value = item.name;
      if (item.country) $('placeCountry').value = item.country;
      if (item.countrycode) $('placeCountryCode').value = item.countrycode;
    } else {
      if (inputId === 'placeName') { $('placeName').value = item.name; $('placeType').value = 'city'; }
      else $('placeCity').value = item.name;
      if (item.country) $('placeCountry').value = item.country;
      if (item.countrycode) $('placeCountryCode').value = item.countrycode;
      if (item.state) $('placeRegion').value = item.state;
      $('placeLatitude').value = item.coordinates[1];
      $('placeLongitude').value = item.coordinates[0];
      if (selectedCountry && item.country && norm(item.country) === norm(selectedCountry.name)) {
        $('placeCountryCode').value = selectedCountry.code;
      }
    }
    results.innerHTML = '';
    input.blur();
  });
}
attachGeoAutocomplete('placeName', 'city');
attachGeoAutocomplete('placeCountry', 'country');
attachGeoAutocomplete('placeRegion', 'region');
attachGeoAutocomplete('placeCity', 'city');

function editPlace(id) {
  const p = data.places.find(item => item.id === id);
  if (!p) return;
  openPlaceDialog(p.type || 'place', false);
  editingPlaceId = p.id;
  $('placeDialogTitle').textContent = 'Редактировать запись';
  for (const [field, value] of Object.entries({placeName:p.name, placeCountry:p.country, placeCountryCode:p.countryCode, placeRegion:p.region, placeCity:p.city, placeDate:p.date, placeType:p.type, placeNote:p.note, placeLatitude:p.latitude, placeLongitude:p.longitude, placeAdminLevel:p.adminLevel})) {
    $(field).value = value ?? '';
  }
}

function savePlace(e) {
  if (e.submitter && e.submitter.id !== 'savePlaceBtn') return;
  e.preventDefault();
  const name = $('placeName').value.trim();
  if (!name) return;
  const matchedCountry = countryFeatures.map(f => ({name:countryName(f), code:countryCode(f), iso2:window.MyAtlasGeo.getCountryISO2(f.properties || {})})).find(c => norm(c.name) === norm($('placeCountry').value) || (selectedCountry && norm($('placeCountry').value) === norm(selectedCountry.name) && c.code === selectedCountry.code));
  const record = {
    id: editingPlaceId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    name,
    country: $('placeCountry').value.trim(),
    countryCode: matchedCountry ? matchedCountry.code : $('placeCountryCode').value.trim(),
    region: $('placeRegion').value.trim(),
    city: $('placeCity').value.trim(),
    date: $('placeDate').value,
    type: $('placeType').value,
    adminLevel: $('placeAdminLevel').value || 'ADM1',
    latitude: $('placeLatitude').value === '' ? null : Number($('placeLatitude').value),
    longitude: $('placeLongitude').value === '' ? null : Number($('placeLongitude').value),
    note: $('placeNote').value.trim()
  };
  const index = data.places.findIndex(p => p.id === editingPlaceId);
  if (index >= 0) data.places[index] = record;
  else data.places.push(record);
  editingPlaceId = null;
  const saved = record;
  saveData();
  placeDialog.close();
  if ((saved.type === 'city' || saved.type === 'place') && (saved.latitude === null || saved.longitude === null)) geocodeSavedCities();
  if (saved.latitude !== null && saved.longitude !== null) map.setView([saved.latitude, saved.longitude], Math.max(map.getZoom(), 7));
  if (selectedCountry && countryDialog.open) renderCountryDialog();
}

const map = L.map('map', { worldCopyJump:true, minZoom:2, zoomControl:true, scrollWheelZoom:false }).setView([25,10],2);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=cb1_5p44_1_37461531d9410751cc9dfab7', {
  attribution:'&copy; OpenStreetMap &copy; CARTO',
  subdomains:'abcd',
  maxZoom:19
}).addTo(map);

fetch('https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson')
  .then(r => { if (!r.ok) throw new Error('Не удалось загрузить границы стран'); return r.json(); })
  .then(geo => {
    countryFeatures = geo.features || [];
    countryLayer = L.geoJSON(geo, {
      style: styleCountry,
      onEachFeature: (feature, layer) => {
        layer.on({
          mouseover: e => e.target.setStyle({ weight:1.5, color:'#6e8d7c' }),
          mouseout: e => e.target.setStyle(styleCountry(feature)), // preserve live country state after hover
          click: () => openCountry(feature)
        });
      }
    }).addTo(map);
    refreshVisitedRegions();
    geocodeSavedCities();
  })
  .catch(() => {
    document.querySelector('.map-hint').textContent = 'Не удалось загрузить границы стран. Проверьте подключение к интернету и обновите страницу.';
  });

$('addPlaceBtn').addEventListener('click', () => openPlaceDialog('place', false));
$('placeForm').addEventListener('submit', savePlace);
document.querySelectorAll('[data-close-place]').forEach(button => button.addEventListener('click', () => placeDialog.close('cancel')));
$('toggleCountryVisited').addEventListener('click', () => {
  if (!selectedCountry) return;
  const code = selectedCountry.code;
  const matches = c => (typeof c === 'string' ? c : c.code) === code;
  if (data.visitedCountries.some(matches)) data.visitedCountries = data.visitedCountries.filter(c => !matches(c));
  else data.visitedCountries.push(code);
  saveData();
  renderCountryDialog();
});
$('closeCountryDialog').addEventListener('click', () => countryDialog.close());
countryDialog.addEventListener('close', () => {
  regionRequestToken++;
  if (regionLayer) { map.removeLayer(regionLayer); regionLayer = null; }
  if (citySearchController) citySearchController.abort();
  if (citySearchTimer) clearTimeout(citySearchTimer);
  selectedCountryGeo = null;
  selectedCountry = null;
  selectedAdminLevel = 1;
  currentCityResults = [];
  const hint = document.querySelector('.map-hint');
  if (hint) hint.textContent = 'Выберите страну, чтобы посмотреть её административные регионы и записи о посещениях.';
});
document.querySelectorAll('[data-admin-level]').forEach(button => {
  button.addEventListener('click', () => {
    selectedAdminLevel = Number(button.dataset.adminLevel);
    document.querySelectorAll('[data-admin-level]').forEach(item =>
      item.classList.toggle('active', item === button)
    );
    if (citySearchController) citySearchController.abort();
    $('citySearchInput').value = '';
    $('citySearchResults').textContent = '';
    currentCityResults = [];
    if (selectedCountry) showCountryRegions(selectedCountry, selectedAdminLevel);
  });
});
$('citySearchInput').addEventListener('input', event => {
  const query = event.target.value.trim();
  if (citySearchTimer) clearTimeout(citySearchTimer);
  if (citySearchController) citySearchController.abort();
  currentCityResults = [];
  if (query.length < 2) {
    $('citySearchResults').textContent = query ? 'Введите ещё хотя бы одну букву.' : '';
    return;
  }
  citySearchTimer = setTimeout(() => searchCities(query), 350);
});
$('citySearchResults').addEventListener('click', event => {
  const button = event.target.closest('[data-city-index]');
  if (button) chooseCityResult(Number(button.dataset.cityIndex));
});
$('addCountryCityBtn').addEventListener('click', () => openPlaceDialog('city', true));
$('addCountryRegionBtn').addEventListener('click', () => openPlaceDialog('region', true));
$('addCountryPlaceBtn').addEventListener('click', () => openPlaceDialog('place', true));


let geocodingInProgress = false;
async function geocodeSavedCities() {
  if (geocodingInProgress) return;
  const pending = data.places.filter(p => (p.type === 'city' || p.type === 'place') && p.name &&
    (p.latitude === null || p.latitude === undefined || p.longitude === null || p.longitude === undefined));
  if (!pending.length) return;
  geocodingInProgress = true;
  let changed = false;
  try {
    for (const place of pending) {
      try {
        const countryFeature = countryFeatures.find(f => {
          const c = {name:countryName(f), code:countryCode(f), iso2:window.MyAtlasGeo.getCountryISO2(f.properties || {})};
          return belongsToCountry(place, c);
        });
        const iso2 = countryFeature && window.MyAtlasGeo.getCountryISO2(countryFeature.properties || {});
        const params = new URLSearchParams({q:place.name, limit:'8'});
        if (iso2) params.set('countrycode', iso2.toLowerCase());
        if (place.type === 'city') { params.append('layer','city'); params.append('layer','locality'); }
        const response = await fetch('https://photon.komoot.io/api/?' + params.toString());
        if (!response.ok) continue;
        const geo = await response.json();
        const candidates = (geo.features || []).filter(f => f.geometry && f.geometry.type === 'Point' && f.properties &&
          (!iso2 || String(f.properties.countrycode || '').toUpperCase() === iso2));
        // Prefer an exact name. Photon may return a local-language name for a Russian query.
        const exact = candidates.find(f => norm(f.properties.name) === norm(place.name));
        const match = exact || (iso2 && candidates.length ? candidates[0] : null);
        if (!match) continue;
        const [longitude, latitude] = match.geometry.coordinates;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
        place.latitude = latitude; place.longitude = longitude;
        if (!place.country && match.properties.country) place.country = match.properties.country;
        if (!place.countryCode && match.properties.countrycode) place.countryCode = match.properties.countrycode;
        if (!place.region) place.region = match.properties.state || match.properties.county || '';
        changed = true;
      } catch (error) { console.warn('Geocoding failed:', place.name, error); }
      await new Promise(resolve => setTimeout(resolve, 350));
    }
  } finally {
    geocodingInProgress = false;
    if (changed) saveData();
  }
}

function exportData() {
  const blob = new Blob([JSON.stringify({ app:'MY ATLAS', version:3, exportedAt:new Date().toISOString(), ...data }, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'my-atlas-backup.json';
  a.click();
  URL.revokeObjectURL(url);
}
$('exportBtn').addEventListener('click', exportData);
$('dataBtn').addEventListener('click', () => {
  const choice = confirm('Нажмите OK, чтобы экспортировать резервную копию. Нажмите «Отмена», чтобы выбрать файл для импорта.');
  if (choice) exportData();
  else $('importFile').click();
});
$('importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const incoming = JSON.parse(await file.text());
    if (!Array.isArray(incoming.visitedCountries) || !Array.isArray(incoming.places)) throw new Error('Неверный формат');
    if (!confirm('Импорт заменит текущие данные MY ATLAS. Продолжить?')) return;
    data = { visitedCountries:incoming.visitedCountries, places:incoming.places };
    saveData();
    alert('Данные успешно импортированы.');
  } catch {
    alert('Не удалось импортировать файл. Проверьте, что это резервная копия MY ATLAS.');
  } finally {
    e.target.value = '';
  }
});
$('locateBtn').addEventListener('click', () => {
  if (!navigator.geolocation) { alert('Геолокация не поддерживается этим браузером.'); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude } = pos.coords;
    L.popup().setLatLng([latitude, longitude]).setContent(
      '<div class="country-popup"><strong>Вы находитесь здесь</strong><span>Добавить это место в атлас?</span><br><button id="confirmGps" class="primary-btn" style="margin-top:10px;padding:8px 10px">Подтвердить место</button></div>'
    ).openOn(map);
    map.setView([latitude, longitude],8);
    setTimeout(() => {
      const b = document.getElementById('confirmGps');
      if (b) b.addEventListener('click', () => {
        editingPlaceId = null;
        $('placeForm').reset();
        $('placeName').value = 'Моё местоположение';
        $('placeType').value = 'place';
        $('placeDialogTitle').textContent = 'Добавить место';
        $('placeLatitude').value = latitude;
        $('placeLongitude').value = longitude;
        $('placeDialog').showModal();
        map.closePopup();
      });
    }, 0);
  }, err => alert(err.code === 1 ? 'Доступ к геолокации не разрешён.' : 'Не удалось определить местоположение. Проверьте настройки GPS.'), {
    enableHighAccuracy:true, timeout:12000, maximumAge:60000
  });
});

render();
geocodeSavedCities();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
