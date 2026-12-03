# Security policy

Deplay runs other people's code (builds, web services, browser shells), so security reports are taken seriously and read quickly.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Use one of these private channels:

- GitHub: [report a vulnerability](https://github.com/FabrichJean/DePlay/security/advisories/new) (private security advisory).
- E-mail: contact@fabrich.site

Please include what you found, how to reproduce it, and what an attacker could do with it. A short proof of concept is enough.

You can expect:

- an acknowledgement within **3 days**;
- a first assessment within **7 days**;
- a fix or a mitigation date for confirmed issues, and credit in the release notes if you want it.

Deplay is maintained by one person, so these are best-effort targets, not guarantees.

## Scope

In scope:

- this repository (the Nuxt app, the build worker, the shell gateway, the CLI, the Android app, the deployment scripts);
- the hosted instance at `ondeplay.fabrich.site` and the sites it publishes under `*.fabrich.site`.

Of particular interest: escaping a build or shell container, reading another user's project, secrets or bucket files, bypassing the roles of a project team, authentication or authorisation flaws, and cross-site scripting from published sites against signed-in users.

Out of scope: denial of service by volume, social engineering, physical attacks, reports from automated scanners without a demonstrated impact, and issues in third-party services (Clerk, GitHub) that should go to their own programs.

## Rules for testing the hosted instance

- Use your own account and your own projects. Never access, change or delete another user's data.
- Do not run load tests or scans that degrade the service.
- Stop and report as soon as you can show the issue; do not keep exploiting it.

Good-faith research that follows these rules will not be pursued.

## Supported versions

Only the latest commit on `main` is supported. Self-hosters should stay up to date.

## Running your own instance

Hardening notes for self-hosting (secrets encryption key, container isolation, backups, firewall) are in [deploy/README.md](deploy/README.md).
