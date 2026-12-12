# Local storage and backups

- v0.4 uses the isolated browser key `my-atlas-data-v04`.
- v0.3 key `my-atlas-data-v02` is not read, modified or deleted by this adapter.
- A fresh v0.4 installation starts with an empty atlas.
- Import is always explicit. A selected v3 backup is migrated in memory, then saved only after validation.
- Export returns a complete JSON backup.
- Local storage is per browser/device; this is not cloud sync.
- Do not use the clear operation without first exporting a backup.
