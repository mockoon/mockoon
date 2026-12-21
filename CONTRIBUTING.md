# Contributing to Mockoon

Mockoon thrives on community contributions, and there are many ways to get involved! You can report bugs, open issues, submit pull requests, or suggest new features. All contributions are appreciated. However, it's important to note that Mockoon's core promise is to remain easy to use, and after years of development, it is mostly feature-complete.

While we're always open to enhancing the application, we strive to balance adding new features with maintaining simplicity and ensuring long-term maintainability. For this reason, not every feature suggestion will be implemented—especially if it falls outside Mockoon's scope, introduces unnecessary complexity (particularly in terms of user experience), or lacks strong community interest.

That said, we value your input and welcome open discussions! 🙂

How do we decide what to work on next? We don't have a strict roadmap, but we do have a few guidelines:

- We prioritize bug fixes and performance improvements.
- We consider features that are highly requested by the community.
- We have our own ideas for improving the application, often aligned with our commercial offering ([Mockoon Pro](https://mockoon.com/pro/)) and our own usage of the applications.
- We consider less requested features that are easy to implement and maintain, or that have a low impact on the application's complexity (e.g., adding a new templating helper).

What **we recommend before contributing**:

- Take some time to understand the application's existing features and limitations by reading the [documentation](https://mockoon.com/docs/latest/).
- Search through [Mockoon's GitHub issues](https://github.com/mockoon/mockoon/issues) to see if your bug report or feature request has already been addressed, implemented, or declined.
- If you're uncertain whether a feature fits Mockoon's scope or if an issue is indeed a bug, [start a discussion first](https://github.com/mockoon/mockoon/discussions). This helps clarify ideas before creating an issue or working on a pull request.
- Before starting work, ask on the relevant issue to work on it and discuss the proposed approach with the maintainers. Please wait for confirmation before submitting a pull request.

You can discuss all things related to Mockoon and ask for help on the [official community](https://github.com/mockoon/mockoon/discussions).

What **we don't recommend**:

- Opening a pull request before discussing the work with the maintainers and getting confirmation on the issue. Unsolicited pull requests, including AI-generated pull requests submitted without prior discussion, will be closed.
- Opening a new issue without providing a way to reproduce the bug or a clear description of the feature request. This can lead to misunderstandings and delays in addressing the issue.

What to **keep in mind when contributing to an open-source project**:

- Your timing may not align with the maintainers' availability. You may open an issue or, after a maintainer has confirmed the work, a pull request and not receive an immediate response. Please be patient and respectful.
- Your feature request or bug report may not be accepted. The maintainers have to balance many factors when deciding what to include in the application. If your request is declined, it doesn't mean your contribution isn't valued.

## Contributing and issues assignment

We usually prefer to assign issues to contributors who are actively working on them. This helps avoid duplicated work and ensures that the assignee is the person who will be working on the issue (yes it's old-fashioned!). We don't need contributors to act as a pass-through for AI-generated work: maintainers can use AI directly. Contributions should come from people who are engaged with the issue, understand the change, and can discuss and own the work.

We recommend the following workflow:

- Check for **opened unassigned** issues or open a new one (after searching for closed issues).
- Comment on the issue to ask to work on it and discuss the proposed implementation with the maintainers before starting.
- Once the approach is agreed upon, a maintainer can assign the issue to you. Wait for the issue to be assigned before starting development. As a rule, the assignee is the person doing the work and participating in the discussion.

## AI use

AI assistants are allowed as tools. What we don't want is a contributor simply passing along AI-generated work: that adds an unnecessary layer and cognitive load, when maintainers can use AI directly. You must ask to work on an issue and discuss the approach with the maintainers before starting, whether or not you use AI. Pull requests submitted without that prior discussion will be closed. Since we are humans maintaining this project, we value clear, authentic communication, especially during code reviews and when feedback is provided.

We expect contributors to:

- Disclose if they are using AI tools to generate code or text.
- Be able to explain their code and the rationale behind a fix or feature.
- Verify the quality and correctness of the AI-generated content.

If an interaction feels automated, one-way, or if a contributor cannot demonstrate a clear understanding of their submission, we reserve the right to refuse the contribution.

## Monorepo

Mockoon is using a monorepo setup (with NPM workspaces). We have 6 packages in the `./packages/` folder:

**Libraries** used by the desktop application and the CLI:

- _@mockoon/commons_: this library contains mostly typings, utils and migrations designed to be used in both the browser and Node.js environments. Thus, it is safe to use in the desktop Electron's main or renderer processes, and the CLI.
- _@mockoon/commons-server_: this library contains mostly "server side" code designed to be used in a Node.js environment. Thus, it is safe to use it in the desktop application Electron's main process and the CLI, but **not** in the desktop application Electron's renderer process.
- _@mockoon/cloud_: this library contains mostly types and utils to interact with the Mockoon Cloud API.

**Applications**:

- _@mockoon/cli_; the CLI built with Oclif
- _@mockoon/app_: the desktop application built with Electron and Angular (for the renderer process), and the web app (only the Angular part).

## Build and run the applications locally during development

Prepare the repository:

1. Clone the repository: `git@github.com:mockoon/mockoon.git`.
2. Install the dependencies and create internal symlinks (using NPM workspaces): `npm install`.
3. Build the 2 libraries: `npm run build:libs`. You can also build them in watch mode with `npm run build:libs:watch`.

For the CLI:

- Build the CLI: `npm run build:cli`.
- Test CLI's command by running `./packages/cli/bin/run {command} args` where "command" is a CLI command like `start`, `stop`, etc.

For the desktop application:

- Build the application processes (Electron main and renderer processes) `npm run build:desktop:dev` or in watch mode `npm run build:desktop:dev:watch`.
- Start the application with `npm run start:desktop:dev`. The application will restart automatically when you make changes to the `commons` or `commons-server` libraries or to the desktop application's code.

### VSCode remote debugging

To debug the desktop application, you can use the VSCode launch configuration `Desktop: All processes` (You need to stop the `npm run start:desktop:dev` command). It will start the application in debug mode and attach the debugger to it. You will then be able to set breakpoints in VSCode on the desktop application's code and on the libraries code (`commons` or `commons-server`).

## Work on your feature or bugfix

- Start your `feature` or `fix` from `main`
- Cover it with automated tests. You will find them in the `test` folders of each package. Please try to cover at least the easiest test cases of your feature.
- Preferably squash your commits, except when it makes sense to keep them separate (one refactoring + feature development)
- Do not forget to add "Closes #xx" in one of the commit messages or in the pull request description (where xx is the GitHub issue number).

Branches naming convention:

- features and enhancements: `feature/{issue_number}-description`
- bug fixes: `fix/{issue_number}-description`
- chores: `chore/{issue_number}-description`

## Adding migrations

When a feature or bugfix requires a change in the data model (`Environment`, `Route`, `RouteResponse`, etc.) you may have to add a new migration:

- Add a new migration function in the @mockoon/commons library `./packages/commons/src/libs/migrations.ts` file.
- Add a new test for the migration in the same library `./packages/commons/test/data/migrations/{MIGRATION_ID}/environments.json` and `./packages/commons//test/suites/migrations.spec.ts` files.
- Use the script `./packages/app/scripts/migrate-tests.js` in the app package in order to migrate the tests' JSON samples (usually located in `./packages/{package_name}/test/data/...`) to the latest migration. Please note that some folders/sample files are excluded from the migration on purpose.

Some data model changes may not require a migration, for example, adding a new choice in an enum (translated in the UI by a dropdown).

> ⚠️ All data model changes must be release in a **major** version. In any case, please discuss the migration with the maintainers.

## Lint and format

ESLint rules and Prettier code styling are enforced by the continuous integration pipeline. Please fix all the ESLint issues and format your code using Prettier before pushing.

## Run the tests

Some unit and integration tests are present in the 4 packages. First you need to build the following 4 packages:

1. `npm run build:libs`.
2. `npm run build:cli`.
3. `npm run build:desktop:ci`.

After the packages are build, you can run the tests necessary to your changes:

- `npm run test:commons`
- `npm run test:commons-server`
- `npm run test:libs` (includes `commons` and `commons-server`)
- `npm run test:cli`

To run the desktop application tests, first you need to package the application for your platform. Run one of the following commands:

- `npm run package:desktop:test:win`
- `npm run package:desktop:test:mac`
- `npm run package:desktop:test:linux`

This will create a packaged version of the desktop application (without installer) in the `./packages/app/packages/{win-unpacked|mac|linux-unpacked}` folder.

You can then run the tests with one of the following commands:

- `npm run test:desktop:win`
- `npm run test:desktop:mac`
- `npm run test:desktop:linux`

You can also run a single test file with the following commands (from the monorepo root level):

- `npm run test:desktop:{win|mac|linux} -- -- --spec "filename.spec.ts"`

All tests will also be run on each commit or pull request in the CI environment. You can perfectly rely on the CI to check if your changes are breaking the tests or not.

> ℹ️ Note: Since update v7.0.0 where dependencies were updated (especially Webdriverio and Electron 29), running the desktop tests against an unpackaged version of the application using the `node_modules` binary (e.g. `node_modules/.bin/electron app=dist/app.js`) is not working anymore.

### Simulate CI locally with Docker

If you cannot trigger GitHub Actions (for example on a private security fork), you can simulate the Linux PR checks from `./.github/workflows/ci.yml` locally using Docker (`./scripts/ci.Dockerfile` and `./scripts/run-ci.sh`).

This runs the checks in a clean Node `24.15.0` Linux container with `Xvfb` for the desktop tests (Windows and macOS jobs are excluded). Your repository is mounted read-only and copied into the container without `node_modules` or build outputs, so your local development dependencies remain untouched.

1. **Build the CI image once** from the monorepo root:

   ```bash
   docker build -f scripts/ci.Dockerfile -t mockoon-ci ./scripts
   ```

2. **Run all checks and tests automatically** (`lint`, `format`, `libs`, `serverless`, `cli`, and all Linux `desktop` tests — `all` is the default):

   - Linux / macOS:

     ```bash
     docker run --rm --shm-size=1g -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm -v mockoon-ci-cache:/root/.cache mockoon-ci
     ```

   - Windows (Git Bash):

     ```bash
     MSYS_NO_PATHCONV=1 docker run --rm --shm-size=1g -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm -v mockoon-ci-cache:/root/.cache mockoon-ci
     ```

   - Windows (PowerShell):

     ```powershell
     docker run --rm --shm-size=1g -v "${PWD}:/src:ro" -v mockoon-ci-npm:/root/.npm -v mockoon-ci-cache:/root/.cache mockoon-ci
     ```

   > 💡 `--shm-size=1g` gives Chromium/Electron enough shared memory, and the two named volumes cache npm packages and Electron downloads between runs. In Git Bash on Windows, `MSYS_NO_PATHCONV=1` prevents MSYS2 from rewriting `-v "$(pwd):/src:ro"`.

3. **Run only one job or only one desktop test** by adding a target (and optional arguments) at the end of the `docker run` command:

   - Run only one job (`lint`, `libs`, `serverless`, `cli`, `desktop`, or `desktop-smoke`):

     ```bash
     # Git Bash on Windows (omit MSYS_NO_PATHCONV=1 on Linux/macOS)
     MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm mockoon-ci lint
     MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm mockoon-ci libs
     MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm mockoon-ci cli
     MSYS_NO_PATHCONV=1 docker run --rm --shm-size=1g -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm -v mockoon-ci-cache:/root/.cache mockoon-ci desktop
     ```

   - Run only one desktop test file (passes `--spec` to WebdriverIO):

     ```bash
     MSYS_NO_PATHCONV=1 docker run --rm --shm-size=1g -v "$(pwd):/src:ro" -v mockoon-ci-npm:/root/.npm -v mockoon-ci-cache:/root/.cache mockoon-ci desktop --spec "basic-calls.spec.ts"
     ```

   - Available targets:
     - `all` *(default)* — runs `lint`, `format`, `libs`, `serverless`, `cli`, and all Linux `desktop` tests
     - `lint` — ESLint and Prettier checks
     - `libs` — build and test `@mockoon/commons` and `@mockoon/commons-server`
     - `serverless` — build and test `@mockoon/serverless`
     - `cli` — build and test `@mockoon/cli`
     - `desktop` — build, package (`linux-unpacked`), and run Linux WebdriverIO desktop tests (forwards extra arguments such as `--spec "filename.spec.ts"` or `--shard=1/4`)
     - `desktop-smoke` — shortcut for `desktop --spec "basic-calls.spec.ts"`

   > ℹ️ Note: GitHub Actions also runs `test-libs` and `test-cli` on a Node version matrix (`18`, `20`, `22`, `24`, `26`); this container uses Node `24.15.0` to match the lint, serverless, and Linux desktop jobs.

## Open a pull request

Open a pull request to be merged in the `main` branch. All branches should start from `main` and must be merged into `main`. Ask one maintainer to review the code.

---

## **[Maintainers only]** Build, package and release the applications for production

- Increment all the packages version (which follows [semver](https://semver.org/)) using `npm run set-versions`.
- Push.

> Versions are synchronized between the desktop application, CLI and the libraries. We release all of them at the same time with a **major** version bump when a data migration is included in the release, or when new common features are added (common = feature working in both desktop and CLI). The libraries can be released independently from the desktop application for minor and patch versions when the changes are only affecting the libraries.

**Desktop application's process:**

> /!\\ Respect the desktop tag format `vx.x.x` and the GitHub release creation as the desktop application automated update depends on it.

1. Create a GitHub release targeting the `vx.x.x` tag.

> /!\\ Mark the release as a pre-release, and only set it as a final release when all binaries are successfully build, tested and uploaded. Otherwise, it will trigger the auto-update for versions <1.19.0.

The desktop Electron application will be packaged using the local symlinked libraries. So, the desktop's release can be independent from the libraries release.
The GitHub workflow will automatically package the application for different platforms with `npm run package:win|mac|linux`. Including Windows/macOS code signing and notarization. Code signing is currently managed by @255kb.
Binaries will be saved as Actions artifacts.

2. Manually test the binaries if needed (changes not covered by automated tests).

3. Upload the artifacts binaries to the new GitHub release.

4. Publish the release (remove the "pre-release" label).

**Libs' process (commons, commons-server, CLI):**

Create a `libs-vx.x.x` tag to automatically release all the libraries on NPM (commons, commons-server, CLI).

> /!\\ Do not create a **GitHub release** for the libs, as desktop versions <=1.19.0 relies on https://api.github.com/repos/mockoon/mockoon/releases/latest to get the latest release version. As we are using a monorepo, this would mess up the legacy auto update from the desktop application.

### Building the desktop application locally in production mode

To build the desktop application locally in production mode, you can use the following commands:

- `npm run build:libs` to build the libraries.
- `npm run build:desktop:prod` to build the application processes (Electron main and renderer processes).
- `npm run package:desktop:win` to package the application for Windows.
- Or `npm run package:desktop:mac:unsigned` to package the application for macOS.
- Or `npm run package:desktop:linux` to package the application for Linux.

This will create a packaged version of the desktop application in the `./packages/app/packages/` folder.

> 💡 Note: Code signing should be ignored on Windows when building locally. For macOS, the command `npm run package:desktop:mac:unsigned` will create an unsigned package, ignoring code signing and notarization.

## Desktop application distribution

Some manual steps are required in order to properly distribute the application:

- the API repository (private) desktop release files must be updated. This will update the download links on the website.
- A pull request must be created to update Homebrew Cask repository (update the `version` and the `sha256` hash in the `Casks/mockoon.rb` file and open a PR).
- Binary must be uploaded to the Snap store manually with `snapcraft upload --release=stable ./mockoon-{version}.snap` command.
- Arch Linux repository must be updated (Docker image and script can be used in `./scripts/aur-version-bump`).
- Chocolatey package should be automatically updated after some days.
