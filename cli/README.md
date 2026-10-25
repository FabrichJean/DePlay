# deplay-cli

Deploy a local website to [Deplay](https://deplay.fabrich.site) from your terminal.

```sh
npx deplay-cli login --token dpl_xxxxxxxx
npx deplay-cli deploy
```

Or install it once: `npm install -g deplay-cli`, then use the `deplay` command.

Requires Node.js 18.17 or later.

## 1. Create a token

In Deplay, open **Settings → CLI tokens**, give the token a name (e.g. your machine) and create it.
Copy it right away: it is only shown once.

```sh
deplay login --token dpl_xxxxxxxx
```

The token is saved in `~/.config/deplay/config.json` (readable only by you).
`deplay whoami` checks it, `deplay logout` forgets it. To revoke it for good, use Settings → CLI tokens.

## Open a shell on a project

```sh
deplay shell my-project   # a terminal on the project's workspace
deplay shell              # the project linked to the current folder (.deplay/)
```

This needs a token created with **Allow this token to open project shells** (Settings → CLI tokens).
It opens the same isolated container as the Shell page: run it twice to get two tabs in the same container.
The project's environment variables and your GitHub access are only available from the web page, never from the CLI.
Output from the container is filtered (clipboard-writing escape sequences are removed).

### Background processes

In any shell, `dpl start -n web npm start` runs a command detached from the terminal (it keeps running if you close that tab),
`dpl ps` lists them, `dpl logs web -f` follows the output, `dpl stop web` (or `dpl stop all`) stops them, `dpl restart web` runs one again. `dpl help` has the details.
They live as long as the shell session does: closing the last tab ends everything.

### Public links from the CLI

Name and duration are yours to choose: `share 3000 name=my-demo ttl=60` gives `https://my-demo.fabrich.site` for one hour.
Before creating anything, the CLI checks that the name is valid, free and not reserved or already served by another site,
that port 3000 is shareable and that your server answers on it, then asks you to confirm (`-y` skips the question).
Without a name you get a random address (`sh-…`). From another terminal: `deplay share my-project 3000 --name my-demo --ttl 60`.


Start your server in the shell (it must listen on `0.0.0.0`, on port 3000, 3001, 4000, 4200, 4321, 5000, 5173, 8000, 8080 or 8888), then:

- **In the shell itself:** press `Ctrl+]` (or type `~c` at the start of a line, like ssh) to get a `deplay>` prompt, even while your server is running in the foreground:
  `share 3000` creates the link, `links` lists them, `stop 3000` (or `stop all`) closes them, Enter goes back to the shell.
- **From another terminal:** `deplay share my-project 3000`, `deplay share my-project --list`, `deplay share my-project --stop all`.

Add `nowarn` (`share 3000 nowarn`) or `--no-warning` (`deplay share my-project 3000 --no-warning`) to skip the warning page for that link. A link works while the shell stays open (2 hours at most), visitors first see a warning page by default, and there are at most 3 links per session.

## 2. Deploy a folder

```sh
deplay deploy            # current folder
deplay deploy ./my-site  # another folder
```

**First deploy:** the CLI detects the framework from `package.json` (Nuxt, Next.js, Vite, otherwise static HTML),
asks for a project name, then creates the project. The folder is then linked to it through `.deplay/project.json`.
This file holds no secret (only the project's id and name): commit it if you deploy from CI.

**Next deploys:** the files are re-uploaded and the site is rebuilt. The build logs are shown live,
followed by the site's address.

Deplay runs the install and build commands on its side: send the sources, not the build output.
For a site that is already built, deploy the output folder as static HTML:

```sh
deplay deploy ./dist --preset static
```

### Options

| Option | Description |
|---|---|
| `--name <name>` | Project name, 3–40 lowercase letters, digits or dashes (first deploy only) |
| `--preset <preset>` | `nuxt`, `next`, `vite` or `static` |
| `--build-command <cmd>` | Replace the build command |
| `--install-command <cmd>` | Replace the install command |
| `--output-dir <dir>` | Replace the output folder |
| `--new` | Ignore `.deplay/` and create a new project |
| `--no-wait` | Don't follow the build |
| `-y`, `--yes` | No questions: use the detected values |
| `--api <url>` | Deplay server URL |

## Excluded files

Never sent: `node_modules`, `.git`, `.deplay`, `.env` and `.env.*` (except `.env.example`), as well as the
framework's build folders (`.nuxt`, `.output`, `.next`, `out`, `dist`).

To exclude more, add a `.deplayignore` file at the root of the folder, using the same syntax as `.gitignore`:

```
drafts/
*.psd
/notes.md
```

Environment variables are managed in the project's page on Deplay, not sent from your `.env` file.

## Limits

200 MB and 5,000 files per upload, within your account's storage quota.
Only websites are supported for now; web services are deployed from the Deplay dashboard.

## CI

```sh
DEPLAY_TOKEN=dpl_xxxxxxxx npx deplay-cli deploy --yes
```

Deploy once from your machine and commit `.deplay/project.json`, so that CI updates the same project.

`DEPLAY_TOKEN` and `DEPLAY_API_URL` take precedence over the saved configuration.
