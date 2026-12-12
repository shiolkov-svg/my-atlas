/**
 * MY ATLAS 0.4 — interface localization.
 * Geographic entity names are not translated here; they live in entity.names.
 */
export const DEFAULT_LANGUAGE = "ru";
export const SUPPORTED_LANGUAGES = Object.freeze(["ru", "en"]);

const messages = {
  ru: {
    appName: "MY ATLAS",
    subtitle: "Мой атлас путешествий",
    countries: "Страны",
    regions: "Регионы",
    cities: "Города",
    places: "Места",
    myAtlas: "Мой атлас",
    visited: "Посещено",
    wishlist: "Хочу посетить",
    notVisited: "Не отмечено",
    notes: "Заметки",
    addNote: "Добавить заметку",
    edit: "Изменить",
    delete: "Удалить",
    save: "Сохранить",
    cancel: "Отмена",
    searchCity: "Найти город",
    cityName: "Название города",
    chooseCountry: "Выберите страну",
    chooseResult: "Выберите подходящий вариант",
    region: "Регион",
    coordinates: "Координаты",
    noResults: "Ничего не найдено",
    searchError: "Не удалось выполнить поиск",
    confirmLocation: "Подтвердите выбранное место",
    exportData: "Экспорт данных",
    importData: "Импорт данных",
    language: "Язык интерфейса",
    nameDisplay: "Отображение названий",
    automatic: "Автоматически",
    localName: "Местное название",
    internationalName: "Международное название",
    notePlaceholder: "Что запомнилось, понравилось или удивило?",
    noteDate: "Дата впечатления",
    emptyNotes: "Заметок пока нет",
    mapAttribution: "Картографические данные © OpenStreetMap contributors"
  },
  en: {
    appName: "MY ATLAS",
    subtitle: "My travel atlas",
    countries: "Countries",
    regions: "Regions",
    cities: "Cities",
    places: "Places",
    myAtlas: "My atlas",
    visited: "Visited",
    wishlist: "Want to visit",
    notVisited: "Not marked",
    notes: "Notes",
    addNote: "Add a note",
    edit: "Edit",
    delete: "Delete",
    save: "Save",
    cancel: "Cancel",
    searchCity: "Find a city",
    cityName: "City name",
    chooseCountry: "Choose a country",
    chooseResult: "Choose the matching result",
    region: "Region",
    coordinates: "Coordinates",
    noResults: "No results found",
    searchError: "Search failed",
    confirmLocation: "Confirm the selected place",
    exportData: "Export data",
    importData: "Import data",
    language: "Interface language",
    nameDisplay: "Place-name display",
    automatic: "Automatic",
    localName: "Local name",
    internationalName: "International name",
    notePlaceholder: "What stood out, pleased or surprised you?",
    noteDate: "Date of impression",
    emptyNotes: "No notes yet",
    mapAttribution: "Map data © OpenStreetMap contributors"
  }
};

export function getLanguage(value) {
  return SUPPORTED_LANGUAGES.includes(value) ? value : DEFAULT_LANGUAGE;
}

export function t(key, language = DEFAULT_LANGUAGE) {
  const lang = getLanguage(language);
  return messages[lang][key] ?? messages[DEFAULT_LANGUAGE][key] ?? key;
}

export function getDisplayName(names = {}, mode = "auto", language = DEFAULT_LANGUAGE) {
  const lang = getLanguage(language);
  const local = String(names.local || "").trim();
  const international = String(names.international || "").trim();
  const aliases = Array.isArray(names.aliases) ? names.aliases : [];

  if (mode === "local") return local || international || aliases[0] || "";
  if (mode === "international") return international || local || aliases[0] || "";
  if (lang === "en") return international || local || aliases.find(Boolean) || "";
  return local || aliases[0] || international || "";
}
