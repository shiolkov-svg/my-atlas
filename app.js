const STORAGE_KEY = 'my-atlas-data-v02';
const emptyData = () => ({ visitedCountries: [], places: [] });
let data = loadData();
let selectedCountry = null;
let countryLayer = null;
const countryDialog = document.getElementById('countryDialog');
const placeDialog = document.getElementById('placeDialog');

function loadData(){ try { return {...emptyData(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')}; } catch { return emptyData(); } }
function saveData(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); render(); }
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function countryName(feature){const p=feature.properties||{};return p.ADMIN||p.name||p.NAME||'Неизвестная страна';}
function countryCode(feature){const p=feature.properties||{};return p.ISO_A3||p.ADM0_A3||p.iso_a3||countryName(feature);}
function isVisited(feature){return data.visitedCountries.includes(countryCode(feature));}
function styleCountry(feature){return {color:'#c8d2cc',weight:.65,fillColor:isVisited(feature)?'#668a78':'#e8eeea',fillOpacity:1};}

const map=L.map('map',{worldCopyJump:true,minZoom:2,zoomControl:true,scrollWheelZoom:false}).setView([25,10],2);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=cb1_5p44_1_37461531d9410751cc9dfab7',{attribution:'&copy; OpenStreetMap &copy; CARTO',subdomains:'abcd',maxZoom:19}).addTo(map);
fetch('https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson')
 .then(r=>{if(!r.ok)throw new Error('Не удалось загрузить границы стран');return r.json();})
 .then(geo=>{
   countryLayer=L.geoJSON(geo,{style:styleCountry,onEachFeature:(feature,layer)=>{
     layer.on({mouseover:e=>e.target.setStyle({weight:1.5,color:'#6e8d7c'}),mouseout:e=>countryLayer.resetStyle(e.target),click:()=>openCountry(feature)});
   }}).addTo(map);
 })
 .catch(()=>{document.querySelector('.map-hint').textContent='Не удалось загрузить границы стран. Проверьте подключение к интернету и обновите страницу.';});

function openCountry(feature){selectedCountry={name:countryName(feature),code:countryCode(feature)};const visited=data.visitedCountries.includes(selectedCountry.code);document.getElementById('countryTitle').textContent=selectedCountry.name;document.getElementById('countryStatus').textContent=visited?'Эта страна уже есть в списке посещённых.':'Эта страна пока не отмечена в вашем атласе.';document.getElementById('toggleCountryBtn').textContent=visited?'Убрать отметку':'Отметить посещённой';countryDialog.showModal();}
document.getElementById('toggleCountryBtn').addEventListener('click',e=>{e.preventDefault();if(!selectedCountry)return;const i=data.visitedCountries.indexOf(selectedCountry.code);if(i>=0)data.visitedCountries.splice(i,1);else data.visitedCountries.push(selectedCountry.code);saveData();countryDialog.close();if(countryLayer)countryLayer.setStyle(styleCountry);});

function render(){document.getElementById('countryCount').textContent=data.visitedCountries.length;document.getElementById('placeCount').textContent=data.places.length;document.getElementById('regionCount').textContent=data.places.filter(p=>p.type==='region').length;const list=document.getElementById('placesList');if(!data.places.length){list.innerHTML='<div class="empty-state">Пока здесь пусто.<br>Добавьте первое место или выберите страну на карте.</div>';return;}list.innerHTML=data.places.slice().reverse().map(p=>`<div class="place-item"><div class="place-main"><div class="place-name">${esc(p.name)}</div><div class="place-meta">${[p.city,p.region,p.country,p.date].filter(Boolean).map(esc).join(' · ')||'Без дополнительных данных'}${p.note?`<br>${esc(p.note)}`:''}</div></div><span class="place-tag">${p.type==='city'?'Город':p.type==='region'?'Регион':'Место'}</span><button class="delete-place" data-delete="${esc(p.id)}" aria-label="Удалить запись">×</button></div>`).join('');list.querySelectorAll('[data-delete]').forEach(btn=>btn.addEventListener('click',()=>{data.places=data.places.filter(p=>p.id!==btn.dataset.delete);saveData();}));}
render();

document.getElementById('addPlaceBtn').addEventListener('click',()=>placeDialog.showModal());
document.getElementById('placeForm').addEventListener('submit',e=>{if(e.submitter?.id!=='savePlaceBtn')return;e.preventDefault();const name=document.getElementById('placeName').value.trim();if(!name)return;data.places.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),name,country:document.getElementById('placeCountry').value.trim(),region:document.getElementById('placeRegion').value.trim(),city:document.getElementById('placeCity').value.trim(),date:document.getElementById('placeDate').value,type:document.getElementById('placeType').value,note:document.getElementById('placeNote').value.trim()});saveData();e.target.reset();placeDialog.close();});

function exportData(){const blob=new Blob([JSON.stringify({app:'MY ATLAS',version:2,exportedAt:new Date().toISOString(),...data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='my-atlas-backup.json';a.click();URL.revokeObjectURL(url);}
document.getElementById('exportBtn').addEventListener('click',exportData);document.getElementById('dataBtn').addEventListener('click',()=>document.getElementById('importFile').click());
document.getElementById('importFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const incoming=JSON.parse(await file.text());if(!Array.isArray(incoming.visitedCountries)||!Array.isArray(incoming.places))throw new Error('Неверный формат');if(!confirm('Импорт заменит текущие данные MY ATLAS. Продолжить?'))return;data={visitedCountries:incoming.visitedCountries,places:incoming.places};saveData();alert('Данные успешно импортированы.');}catch{alert('Не удалось импортировать файл. Проверьте, что это резервная копия MY ATLAS.');}finally{e.target.value='';}});

document.getElementById('locateBtn').addEventListener('click',()=>{if(!navigator.geolocation){alert('Геолокация не поддерживается этим браузером.');return;}navigator.geolocation.getCurrentPosition(pos=>{const {latitude,longitude}=pos.coords;L.popup().setLatLng([latitude,longitude]).setContent('<div class="country-popup"><strong>Вы находитесь здесь</strong><span>Добавить это место в атлас?</span><br><button id="confirmGps" class="primary-btn" style="margin-top:10px;padding:8px 10px">Подтвердить место</button></div>').openOn(map);map.setView([latitude,longitude],8);setTimeout(()=>{const b=document.getElementById('confirmGps');if(b)b.addEventListener('click',()=>{document.getElementById('placeName').value='Моё местоположение';document.getElementById('placeDialog').showModal();map.closePopup();});},0);},err=>alert(err.code===1?'Доступ к геолокации не разрешён.':'Не удалось определить местоположение. Проверьте настройки GPS.'),{enableHighAccuracy:true,timeout:12000,maximumAge:60000});});

if('serviceWorker' in navigator && location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
