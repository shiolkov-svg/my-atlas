function normalize(value){
  return String(value||"")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g,"")
    .toLocaleLowerCase()
    .replace(/[ё]/g,"е")
    .replace(/&/g," and ")
    .replace(/[^\p{L}\p{N}]+/gu," ")
    .replace(/\s+/g," ")
    .trim()
    .replace(/\b(region|province|state|oblast|district|county|viloyati|viloyat|departement|department|prefecture|governorate)\b$/i,"")
    .trim();
}
function entityNames(entity){
  const names=entity?.names||{};
  return [names.local,names.international,...(names.aliases||[])].filter(Boolean).map(normalize).filter(Boolean);
}
function editDistance(a,b){
  if(a===b)return 0;
  if(!a.length)return b.length;
  if(!b.length)return a.length;
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const current=[i];
    for(let j=1;j<=b.length;j++){
      current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    }
    previous=current;
  }
  return previous[b.length];
}
function namesEquivalent(a,b){
  if(!a||!b)return false;
  if(a===b)return true;
  // Fuzzy matching is deliberately limited to long administrative names to avoid
  // accidentally coloring a neighbouring region with a short/common name.
  const shortest=Math.min(a.length,b.length);
  if(shortest<6)return false;
  return 1-editDistance(a,b)/Math.max(a.length,b.length)>=.84;
}
function firstValidCode(values, pattern){
  for(const value of values){
    const candidate=String(value??"").trim().toUpperCase();
    if(pattern.test(candidate))return candidate;
  }
  return null;
}
export function countryIso2FromFeature(feature){
  const props=feature?.properties||{};
  return firstValidCode([
    props["ISO3166-1-Alpha-2"],props.ISO_A2_EH,props.ISO_A2,props.iso_a2,
    props.SOV_A2,props.POSTAL
  ],/^[A-Z]{2}$/);
}
export function countryIso3FromFeature(feature){
  const props=feature?.properties||{};
  return firstValidCode([
    props["ISO3166-1-Alpha-3"],props.ISO_A3_EH,props.ISO_A3,props.iso_a3,
    props.ADM0_A3,props.ADM0_ISO,props.SOV_A3,props.GU_A3
  ],/^[A-Z]{3}$/);
}
export function countryMatchesFeature(country,feature,language="ru"){
  const props=feature?.properties||{};
  const code=countryIso2FromFeature(feature)||"";
  const entityCode=String(country?.countryCode||"").toUpperCase();
  if(code&&entityCode&&code===entityCode)return true;
  const knownNames=entityNames(country);
  const mapNames=[props.name,props.ADMIN,props.admin,props.NAME,props.name_en].filter(Boolean);
  if(code){
    for(const locale of [language,"ru","en"]){
      try{
        const localized=new Intl.DisplayNames([locale],{type:"region"}).of(code);
        if(localized)mapNames.push(localized);
      }catch{/* Intl.DisplayNames may be unavailable in older browsers */}
    }
  }
  const candidates=mapNames.map(normalize).filter(Boolean);
  return knownNames.some(name=>candidates.some(candidate=>namesEquivalent(name,candidate)));
}
export function regionMatchesFeature(region,feature){
  const props=feature?.properties||{};
  const candidates=[
    props.name,props.name_local,props.name_ru,props.name_en,props.name_alt,
    props.shapeName,props.shapeNameLocal,props.shapeNameAlt,props.shapeNameEN,
    props.shapeNameRU,props.shapeISO,props.iso_3166_2,
    props.shapeGroup,props.shapeGroupName,props.admin,props.NAME_1,props.NAME_2
  ].filter(Boolean).flatMap(value=>String(value).split("|")).map(normalize).filter(Boolean);
  const knownNames=entityNames(region);
  return knownNames.some(name=>candidates.some(candidate=>namesEquivalent(name,candidate)));
}
