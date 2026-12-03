# Contributing to Deplay

Thanks for wanting to help. Deplay is small and maintained by one person, so a short, focused contribution is easier to review than a large one.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). By contributing code you agree that it is released under the project's [AGPL-3.0 license](LICENSE).

## Before you start

- **Bug?** Search the [issues](https://github.com/FabrichJean/DePlay/issues) first, then open one with the bug template.
- **Idea or larger change?** Open an issue to discuss it before writing code, so you do not spend time on something that does not fit.
- **Security problem?** Do not open an issue. Follow [SECURITY.md](SECURITY.md).

## Set up

You need Node.js 22. Docker or Podman is only needed to run builds with isolation. See "Run it yourself" in the [README](README.md) for the full local setup:

```sh
npm install
cp deploy/env.example .env     # then edit it for local use
npm run db:migrate
npm run dev                    # http://localhost:3000
```

Authentication uses Clerk. Create a free Clerk development instance and put its test keys in `.env`.

To build projects locally, run the worker in another terminal with `BUILD_ISOLATION=none npm run worker`. Never use `BUILD_ISOLATION=none` on a server.

## Making a change

1. Fork the repository and create a branch from `main` (`fix/short-name` or `feat/short-name`).
2. Keep the change small and on one topic.
3. Add or update tests when you change behaviour. Tests live in `tests/` and use the Node test runner.
4. Run the checks:

   ```sh
   npm test
   npm run build
   ```

5. Open a pull request against `main` and fill in the template.

### Conventions

- **Commits**: a short imperative summary line (`Fix bucket quota check`), then details if needed. One logical change per commit.
- **Code**: follow the style of the surrounding code. Server code is TypeScript under `server/`; the worker and shared utilities are plain ES modules.
- **User-facing text**: the interface is available in English and French. Add both when you add a string (see the existing i18n files).
- **Database**: schema changes go through a Prisma migration (`npm run db:migrate`), never by editing the database by hand.
- **Secrets**: never commit keys, tokens or `.env` files. Use `deploy/env.example` to document a new variable.

## Review

Expect a first answer within about a week. Small, tested pull requests are merged faster. A maintainer may ask for changes or close a pull request that does not fit the project's scope; that is not a judgement on you.

## Questions

Open a [discussion](https://github.com/FabrichJean/DePlay/discussions) or an issue labelled `question`.
