# Localization

- Interface language is stored separately from geographic names.
- Supported UI locales in this foundation: Russian (ru) and English (en).
- Use `t(key, language)` for interface labels; do not hardcode translated UI strings in components.
- Use `getDisplayName(entity.names, preference, language)` for geographic labels.
- Geographic records keep local/international names and aliases; changing UI language does not create a new geographic entity.
- More locale dictionaries can be added without changing stored entity data.
