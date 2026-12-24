# Repository guidance
Use strict TypeScript. Run lint, type checking, database tests, browser tests and the production build before release. Apply new database changes through migrations. Keep credentials out of fixtures. Use tenant-scoped foreign keys, explicit grants and transaction-safe RPCs. Never connect tests to a production project.
