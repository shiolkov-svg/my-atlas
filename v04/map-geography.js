function normalize(value){
  return String(value||"").trim().toLocaleLowerCase().replace(/[ё]/g,"е").replace(/\s+/g," ");
}
function entityNames(entity){
  const names=entity?.names||{};
  return [names.local,names.international,...(names.aliases||[])].filter(Boolean).map(normalize);
}
export function countryIso2FromFeature(feature){
  const props=feature?.properties||{};
  const value=props["ISO3166-1-Alpha-2"]||props.ISO_A2_EH||props.ISO_A2||props.iso_a2||props.SOV_A2||"";
  return /^[A-Z]{2}$/i.test(String(value))?String(value).toUpperCase():null;
}
export function countryIso3FromFeature(feature){
  const props=feature?.properties||{};
  const value=props["ISO3166-1-Alpha-3"]||props.ISO_A3_EH||props.ISO_A3||props.iso_a3||props.ADM0_A3||props.SOV_A3||"";
  return /^[A-Z]{3}$/i.test(String(value))?String(value).toUpperCase():null;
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
  const candidates=new Set(mapNames.map(normalize));
  return knownNames.some(name=>candidates.has(name));
}
export function regionMatchesFeature(region,feature){
  const props=feature?.properties||{};
  const candidates=[
    props.name,props.name_local,props.name_ru,props.name_en,props.name_alt,
    props.shapeName,props.shapeNameLocal,props.shapeNameAlt,props.shapeNameEN,
    props.shapeNameRU,props.shapeISO,props.iso_3166_2
  ].filter(Boolean).flatMap(value=>String(value).split("|")).map(normalize);
  const knownNames=entityNames(region);
  const candidateSet=new Set(candidates);
  return knownNames.some(name=>candidateSet.has(name));
}
