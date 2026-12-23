const STORAGE_KEY = 'my-atlas-data-v02';
const emptyData = () => ({ visitedCountries: [], places: [] });
let data = loadData();
let selectedCountry = null;
let countryLayer = null;
let regionLayer = null;
let regionRequestToken = 0;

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
  if (countryLayer) countryLayer.setStyle(styleCountry);
  if (regionLayer) regionLayer.setStyle(styleRegion);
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
  const candidates = [p['ISO3166-1-Alpha-3'], p.ISO_A3, p.ADM0_A3, p.iso_a3, p.ISO_A3_EH, p.SOV_A3];
  return candidates.find(v => /^[A-Z]{3}$/i.test(String(v || '')) && String(v) !== '-99') || countryName(feature);
}
function norm(s) {
  return String(s || '').trim().toLocaleLowerCase('ru').replace(/\s+/g, ' ');
}
function belongsToCountry(place, country) {
  if (place.countryCode && place.countryCode === country.code) return true;
  return norm(place.country) === norm(country.name);
}
function regionHasRecords(feature, country) {
  const name = window.MyAtlasGeo ? window.MyAtlasGeo.getRegionName(feature) : '';
  return data.places.some(p => p.type === 'region' && belongsToCountry(p, country) &&
    norm(p.name) === norm(name));
}
function styleRegion(feature) {
  const visited = selectedCountry && regionHasRecords(feature, selectedCountry);
  return { color:'#547765', weight:1, fillColor:visited ? '#4f8068' : '#dce9e1', fillOpacity:visited ? .88 : .48 };
}
function openRegion(feature) {
  if (!selectedCountry) return;
  const name = window.MyAtlasGeo.getRegionName(feature);
  $('placeForm').reset();
  $('placeType').value = 'region';
  $('placeDialogTitle').textContent = 'Добавить регион';
  $('placeName').value = name;
  $('placeName').placeholder = 'Название региона';
  $('placeCountry').value = selectedCountry.name;
  $('placeCountryCode').value = selectedCountry.code;
  placeDialog.showModal();
}
async function showCountryRegions(country) {
  const token = ++regionRequestToken;
  if (regionLayer) { map.removeLayer(regionLayer); regionLayer = null; }
  const hint = document.querySelector('.map-hint');
  hint.textContent = 'Загружаем административные регионы…';
  try {
    const geo = await window.MyAtlasGeo.loadADM1(country.code);
    if (token !== regionRequestToken || !selectedCountry || selectedCountry.code !== country.code) return;
    regionLayer = L.geoJSON(geo, {
      style: styleRegion,
      onEachFeature: (feature, layer) => layer.on({
        mouseover: e => e.target.setStyle({ weight:2, color:'#315b47', fillOpacity:.9 }),
        mouseout: e => regionLayer && regionLayer.resetStyle(e.target),
        click: () => openRegion(feature)
      })
    }).addTo(map);
    hint.textContent = 'Регионы загружены. Нажмите на регион, чтобы добавить посещение; данные загружаются по запросу и сохраняются в браузере.';
  } catch (error) {
    if (token === regionRequestToken) hint.textContent = 'Регионы этой страны пока не удалось загрузить: ' + error.message;
  }
}
function countryHasRecords(feature) {
  const country = { name: countryName(feature), code: countryCode(feature) };
  return data.places.some(p => belongsToCountry(p, country));
}
function styleCountry(feature) {
  const hasRecords = countryHasRecords(feature);
  return { color:'#c8d2cc', weight:.65, fillColor:hasRecords ? '#668a78' : '#e8eeea', fillOpacity:1 };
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
  return uniqueBy(entries, p => `${norm(p.country)}|${norm(p.name)}`);
}
function render() {
  const countries = new Set(data.places.filter(p => p.country).map(p => norm(p.country)));
  const cities = getCityEntries();
  const regions = getRegionEntries();
  $('countryCount').textContent = countries.size;
  $('cityCount').textContent = cities.length;
  $('regionCount').textContent = regions.length;
  $('placeCount').textContent = data.places.filter(p => p.type === 'place').length;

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
      <button class="delete-place" data-delete="${esc(p.id)}" aria-label="Удалить запись">×</button>
    </div>`
  ).join('');
  list.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', () => {
    data.places = data.places.filter(p => p.id !== btn.dataset.delete);
    saveData();
    if (selectedCountry) renderCountryDialog();
  }));
}
function renderCountryDialog() {
  if (!selectedCountry) return;
  const records = data.places.filter(p => belongsToCountry(p, selectedCountry));
  $('countryStatus').textContent = records.length
    ? `В атласе ${records.length} ${records.length === 1 ? 'запись' : 'записей'} о посещённых местах.`
    : 'Пока нет записей. Добавьте город, регион или конкретное место — страна не будет считаться посещённой целиком.';
  const list = $('countryPlacesList');
  if (!records.length) {
    list.innerHTML = '<div class="empty-state compact">Здесь пока нет городов и мест.</div>';
    return;
  }
  const typeNames = { city:'Город', region:'Регион', place:'Место' };
  list.innerHTML = records.map(p =>
    `<div class="country-place-row"><div><strong>${esc(p.name)}</strong><small>${typeNames[p.type] || 'Место'}${p.region ? ' · ' + esc(p.region) : ''}${p.date ? ' · ' + esc(p.date) : ''}</small></div></div>`
  ).join('');
}
function openCountry(feature) {
  selectedCountry = { name: countryName(feature), code: countryCode(feature) };
  $('countryTitle').textContent = selectedCountry.name;
  renderCountryDialog();
  countryDialog.showModal();
}
function openPlaceDialog(type = 'place', fromCountry = false) {
  $('placeForm').reset();
  $('placeType').value = type;
  $('placeDialogTitle').textContent = type === 'city' ? 'Добавить город' : type === 'region' ? 'Добавить регион' : 'Добавить место';
  $('placeName').placeholder = type === 'city' ? 'Например, Стамбул' : type === 'region' ? 'Например, Анталья' : 'Например, Старый город';
  if (fromCountry && selectedCountry) {
    $('placeCountry').value = selectedCountry.name;
    $('placeCountryCode').value = selectedCountry.code;
  }
  placeDialog.showModal();
}
function savePlace(e) {
  if (e.submitter && e.submitter.id !== 'savePlaceBtn') return;
  e.preventDefault();
  const name = $('placeName').value.trim();
  if (!name) return;
  data.places.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    name,
    country: $('placeCountry').value.trim(),
    countryCode: $('placeCountryCode').value.trim(),
    region: $('placeRegion').value.trim(),
    city: $('placeCity').value.trim(),
    date: $('placeDate').value,
    type: $('placeType').value,
    note: $('placeNote').value.trim()
  });
  saveData();
  placeDialog.close();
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
    countryLayer = L.geoJSON(geo, {
      style: styleCountry,
      onEachFeature: (feature, layer) => {
        layer.on({
          mouseover: e => e.target.setStyle({ weight:1.5, color:'#6e8d7c' }),
          mouseout: e => countryLayer.resetStyle(e.target),
          click: () => openCountry(feature)
        });
      }
    }).addTo(map);
  })
  .catch(() => {
    document.querySelector('.map-hint').textContent = 'Не удалось загрузить границы стран. Проверьте подключение к интернету и обновите страницу.';
  });

$('addPlaceBtn').addEventListener('click', () => openPlaceDialog('place', false));
$('placeForm').addEventListener('submit', savePlace);
$('closeCountryDialog').addEventListener('click', () => countryDialog.close());
countryDialog.addEventListener('close', () => {
  regionRequestToken++;
  if (regionLayer) { map.removeLayer(regionLayer); regionLayer = null; }
  const hint = document.querySelector('.map-hint');
  if (hint) hint.textContent = 'Выберите страну, чтобы посмотреть её административные регионы и записи о посещениях.';
});
$('addCountryCityBtn').addEventListener('click', () => openPlaceDialog('city', true));
$('addCountryRegionBtn').addEventListener('click', () => openPlaceDialog('region', true));
$('addCountryPlaceBtn').addEventListener('click', () => openPlaceDialog('place', true));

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
        $('placeName').value = 'Моё местоположение';
        $('placeType').value = 'place';
        $('placeDialogTitle').textContent = 'Добавить место';
        $('placeDialog').showModal();
        map.closePopup();
      });
    }, 0);
  }, err => alert(err.code === 1 ? 'Доступ к геолокации не разрешён.' : 'Не удалось определить местоположение. Проверьте настройки GPS.'), {
    enableHighAccuracy:true, timeout:12000, maximumAge:60000
  });
});

render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
