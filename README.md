<div align="center">

<img src="docs/readme/hero.png" alt="Deplay: push your code, get a URL" width="100%">

### Put your projects online in a minute.

Import a GitHub repository, drop a folder, or run one command.
Deplay builds it and gives you an https address.

[**Open the platform**](https://ondeplay.fabrich.site) · [Website](https://deplay.fabrich.site) · [Command line](cli/README.md) · [Run it yourself](#run-it-yourself)

</div>

<br>

> Deplay is built and run by one person, for personal projects and a few independent developers. It is small on purpose, and it is not a Vercel replacement.

## Ship it in a minute

<img src="docs/readme/collage-ship.gif" alt="The import and deploy flow in the console next to npx deplay-cli deploy in a terminal, ending on the live address" width="100%">

1. **Import.** Pick a GitHub repository (private ones too), a folder or a zip.
2. **Check.** Deplay recognises Nuxt, Next.js, Vite or plain HTML and fills in the install, build and output settings. Change what you want.
3. **Deploy.** The build runs in its own isolated container while you watch the log, then your site is live at `https://<name>.fabrich.site` with free HTTPS.

Prefer the terminal? Same result, one command (token: Settings → CLI tokens). Run it again to publish a new version, details in [cli/](cli/README.md).

```sh
npx deplay-cli login --token dpl_xxxxxxxx
npx deplay-cli deploy
```

## Run things, share things

<img src="docs/readme/collage-run.gif" alt="The web services page, a bucket with a share link, and a browser shell with a dev server shared through a public link" width="100%">

- **Web services.** Deploy a **Node.js or Python** process that listens on a port, or **any stack from its Dockerfile**. It gets its own https address, restarts if it crashes, and you read its logs and memory use from the console. Environment variables are stored per project, encrypted, and given to the build and to the running service. A Docker service keeps the files it writes to `/data` between deployments; the console checks the Dockerfile before the first deployment (port, base images, build arguments).
- **A terminal in your browser.** Every project can open a shell: an isolated container on the project's **permanent workspace** (npm, pip, git), with several tabs and background processes (`dpl start`). Share a dev server through a **public link** with the name and duration you choose, or **deploy a folder** of the workspace as a web service. Also from a terminal with `deplay shell` and `deplay share`.
- **Buckets.** File storage with a real file manager: upload files and folders, preview, rename, move, copy, download as zip, and share a file with a link that expires. The content counts in your storage and is never executed.

## Look after it

<img src="docs/readme/collage-operate.gif" alt="Adding a custom domain until it turns active, the uptime page with alerts, and the deployment history with a rollback button" width="100%">

- **Your own domain.** Add it, create the two DNS records Deplay shows you, and the HTTPS certificate is issued for free and renews by itself.
- **Deploys on every push, undo in one click.** Turn on the GitHub webhook and every push to your branch deploys by itself. Something broke? **Roll back** to an earlier version without rebuilding.
- **It tells you first.** Deplay checks your address **every minute** and tells you by e-mail, Slack or Discord when a site goes down, and again when it is back. Web services can also run **scheduled tasks** (cron).

## And also

- **Android app.** Overview, projects, deployments and build logs on your phone, with a CLI token. See [android/](android/README.md).
- **Teams.** Give someone access to one project only, as a **viewer** (read only) or a **developer** (deploy, roll back, shell, files). Add an existing account by e-mail, or send a one-time invitation link that also works for someone with no account yet. Your quotas apply to the shared project.
- **Administration** (`/admin`), for the person who runs the platform: users (suspend, limits, delete), projects, the build queue, containers, shells, buckets, tokens, an audit log with a hash chain, live security checks and system health. Administrators are listed in `.env`, never in the application, and have no usage limits on their own projects.
- **Limits** apply per account (700 MB of storage, 2 web services, 3 shells, 3 buckets, 1 build at a time, 1 GB and 1 CPU per service) and are listed in [config/limits.json](config/limits.json) and on the public site.

---

## Run it yourself

You need Node.js 22. Docker (or Podman) is only needed to run builds with isolation.

```sh
npm install
cp deploy/env.example .env      # then edit it (see below)
npm run db:migrate
npm run dev                     # http://localhost:3000
```

The example file uses the server's paths (`/opt/deplay/...`). Locally, set `DATABASE_URL="file:./dev.db"`, `NUXT_PROJECTS_STORAGE_DIR="./storage/projects"`, your Clerk development keys, and delete the other lines you do not need. Leave `SITE_DOMAIN` and `DEPLAY_APP_URL` empty to use `localhost`. In development the app also serves the public site, so `http://localhost:3000` shows the landing page when you are signed out.

To build projects, start the worker in another terminal. Locally you can skip containers with `BUILD_ISOLATION=none`; never do that on a server.

```sh
npm run worker
```

Other commands: `npm run build`, `npm run db:seed`, `npm test`, `npm run db:claim -- <clerk_user_id>`.

## Put it on a server

Production runs on a single Ubuntu VPS: nginx in front, the app under pm2, the worker under systemd, builds in containers. Everything needed is in [deploy/](deploy/), and [deploy/README.md](deploy/README.md) walks through the installation. Updating is one script:

```sh
sudo /opt/deplay/deploy/update.sh
```

It pulls `origin/main`, installs dependencies, builds, applies migrations, copies the public site and restarts the app and the worker. It stops if the server's copy of the repository has local changes.

**Your own domain.** Set three values in `.env`: `SITE_DOMAIN` (published sites live at `https://<project>.<SITE_DOMAIN>`), `DEPLAY_APP_URL` (the console) and, if you serve the public pages separately, `DEPLAY_LANDING_URL`. The app, the worker, the shell, the CLI and the scripts that write nginx routes all read them; you need a wildcard DNS record and a wildcard certificate for `SITE_DOMAIN`. The static nginx files in [deploy/nginx/](deploy/nginx/) (`deplay-app.conf`, `deplay-sites.conf`, `deplay-landing.conf`) still name the official instance: replace its domain and certificate paths when you copy them. The Android app targets the official instance unless you build it with `-PdeplayBaseUrl=https://console.example.org`.

<details>
<summary><b>How it fits together</b></summary>

<br>

```
Browser / CLI ──► Nuxt app (pages, API)  ──► SQLite (Prisma)
                         │
                         └─ storage/projects/<name>   uploaded files

Shell server (separate process) ◄── browser (WebSocket, one-time ticket from the app)
   └─ one container per session: project workspace in /work, account home in /home/dev

Worker (separate process) ──► reads queued deployments from the database
   ├─ prepares the code (copy or git clone)
   ├─ runs install and build in a container
   └─ publishes: static files for nginx, or a service container on a local port
```

The app and the worker only talk to each other through the database.

| Part | Choice |
|---|---|
| App | Nuxt 4, Vue 3, Nitro |
| Authentication | Clerk (sessions for the dashboard, personal tokens for the CLI) |
| Database | SQLite through Prisma 6 |
| Worker | Node script in [worker/](worker/), outside Nuxt |
| Isolation | One container per build, service and shell session (Podman, rootless) |
| Public site | static HTML in [public/landing-hero-concept/](public/landing-hero-concept/), English and French |
| Android app | native Kotlin / Compose app in [android/](android/), uses the API with a CLI token |

| Address | What it serves |
|---|---|
| `deplay.fabrich.site` | public site (landing, runtimes, docs), static files through nginx |
| `ondeplay.fabrich.site` | the platform: sign-in, dashboard, API |
| `<name>.fabrich.site` | a published project |

</details>

<details>
<summary><b>Repository layout</b></summary>

<br>

```
pages/ components/ layouts/   dashboard (Nuxt); pages/admin/ is the administration
server/api/                   HTTP routes
server/middleware/            landing (dev only), CLI token authentication, CSRF
server/api/admin/             administration routes (404 for everyone but administrators)
server/utils/                 database, storage, limits, mappers
worker/                       build and publish worker, shell server (shell-gateway.mjs), cron, notifications, custom domains
tests/                        unit tests (`npm test`): cron, notifications and SSRF guard, nginx script, security monitor
prisma/                       schema and migrations
config/                       limits, runtimes, reserved names
public/landing-hero-concept/  public site
cli/                          deplay-cli (npm package, published separately)
android/                      the Android app
deploy/                       nginx, systemd, pm2, update script, VPS notes
docs/readme/                  the collages of this page, and the script that builds them
```

</details>

<details>
<summary><b>Security notes</b></summary>

<br>

To report a vulnerability, follow [SECURITY.md](SECURITY.md) (private report, please no public issue).

- Builds run in unprivileged containers with a read-only filesystem, only the build folder mounted, and limits on memory, CPU and processes.
- A project always belongs to one account; another account sees a 404.
- Docker services are built and run by rootless Podman with a separate uid range: root inside the container is an unprivileged uid on the server, not the `deplay` user. Containers keep 7 of the 41 Linux capabilities, cannot gain privileges, and have limits on memory, CPU, processes, image size, writable layer and `/data`. Project variables reach containers through a private `--env-file`, never through the environment of Podman itself (where names such as `CONTAINERS_CONF` would change its behaviour).
- CLI tokens are stored as SHA-256 hashes, shown once, and can be revoked in Settings.
- Sites are published on subdomains of the same registrable domain as the platform. The console limits what a published site can do from there: it only accepts Clerk session tokens issued for its own address (`DEPLAY_APP_URL`, checked through the token's `azp` claim), clears cookies that a published site sets for the whole domain, rewrites the cookie domain of web services to their own address, and refuses state-changing requests from other origins. A separate domain for published sites (`SITE_DOMAIN`) is still the stronger setup before opening sign-ups widely.

</details>

<details>
<summary><b>About the pictures on this page</b></summary>

<br>

The collages are illustrations of the console, drawn with the console's own design tokens and **demo data** (invented names, numbers and addresses). Each one assembles several demo screens and plays their animations together. They are built from [docs/readme/src/](docs/readme/src/) by `node docs/readme/build.mjs`, which needs Playwright and ffmpeg (see the top of that script).

</details>

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through [SECURITY.md](SECURITY.md), not public issues.

## License

Deplay is free software, released under the [GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a network service, the AGPL requires you to offer its source code to the users of that service.
