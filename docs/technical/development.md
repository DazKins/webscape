# Development

## Local setup

Run commands from the repository root unless stated otherwise. Use Node `v24.11.0` (see `client/.nvmrc`), pnpm, and Go.

Configure an OIDC provider and the `auth` settings in the configuration file you will run (`config.dev.json` in the example below), as described in
[Authentication](authentication.md), including the client-secret environment
variable. For provider-free local testing, configure the explicit [no-auth testing mode](authentication.md#no-auth-testing-mode). Startup fails closed until auth is configured. Then build the playable client before starting the server:

```sh
cd client
pnpm install --frozen-lockfile
pnpm run build
cd ..
WEBSCAPE_CONFIG=config.dev.json go run .
```

This runs a temporary dev server at `http://localhost:8080` with frontend caching
and persistence disabled. Stop it with Ctrl+C. Without `WEBSCAPE_CONFIG`, the
server loads `config.json`.

The editor runs separately:

```sh
cd editor
pnpm install --frozen-lockfile
pnpm run dev
```

## Live gameplay during client edits

After installing client dependencies, use two terminals for a local guest session. From the repository root, start Go with the test configuration. It checks that the static directory exists even when Vite serves the client.

```sh
mkdir -p client/dist
WEBSCAPE_CONFIG=config.vite.json go run .
```

In the other terminal, run `cd client && pnpm run dev:game` and open **http://127.0.0.1:5173**. Vite serves the current source and proxies auth and gameplay to Go on 127.0.0.1:18080. Keep the exact browser origin for guest cookies and WebSocket checks. Both ports must be free. If needed, change the two addresses in `config.vite.json` together with your browser URL.

Client edits now use Vite's hot updates or automatic reload. A full page reload starts a fresh guest session. Restart Go after server or authored content changes. Stop both processes with Ctrl+C. Run the production client build for final validation.

This configuration is for loopback testing only. It disables identity verification, persistence and admin commands. Keep both listeners private. Use the regular setup for OIDC, hosted previews and production.

## Build and validation

Run Go checks from the repository root:

```sh
go build ./...
go test ./...
```

For frontend changes, run `pnpm run build` in `client/`, `editor/`, or both as applicable. These commands type-check and build the frontends. Generated `dist/` files must not be edited by hand.

During iteration, run `pnpm run check` in the frontend you changed to type-check without bundling. Both `check` and `build` reuse TypeScript's previous analysis in `node_modules/.cache/tsconfig.tsbuildinfo`. Delete that file for a cold check. Run the full build before submitting changes.

See [persistence](persistence.md) for PostgreSQL integration tests and [authentication](authentication.md#validation) for authentication checks.

## Client build identifier
The top-right build label identifies the loaded client assets by the first eight
characters of their Git commit SHA. Hover over it for the full revision. The
identifier is fixed when Vite starts or builds; rebuild and reload the client to
pick up a different revision.

Local builds detect Git HEAD automatically, including in Git worktrees, and append
`-dirty` when the repository has uncommitted changes (including untracked files).
Set `WEBSCAPE_BUILD_REVISION` to an explicit commit SHA to override detection. An
explicit revision is used as supplied, without an automatic dirty suffix. Builds
without Git metadata or an override show `Build unknown`.

Docker excludes Git metadata, so pass the client source revision at build time:

```sh
docker build --build-arg WEBSCAPE_BUILD_REVISION="$(git rev-parse HEAD)" -t webscape .
```

Build deployments from a clean checkout so that this SHA identifies their source.
The label identifies the client build; it does not version a separately deployed
server or game content.

## Admin chat commands

Enter `/give {item_definition_id} [quantity]` to add items to your inventory, for
example `/give ironSword 3` or `/give gold 1000`. Quantity defaults to one and must
be a whole number from 1 to 2147483647. IDs are defined in
[`itemcatalogue.go`](../../server/game/model/itemcatalogue.go). Stackable items
merge into an existing stack when possible; non-stackable items get separate
instances and inventory slots. The entire quantity must fit. Unknown IDs, invalid
arguments, or insufficient inventory/stack capacity produce a private error
without changing inventory.

Enter `/reset` in the game chat to rebuild your character at the authored player
spawn with the same defaults as a new player, including starter items and a new
random appearance. This wipes inventory, equipment, quests, combat history,
stats, and active actions. Your player ID and name stay the same; other characters
and the world retain their progress. The reset survives reconnects and follows
the normal persistence checkpoint cadence when storage is enabled.

Runtime configuration has two admin settings:

```json
"adminCommands": {
  "enabled": true,
  "playerIds": ["YOUR-PLAYER-UUID"]
}
```

When `enabled` is omitted, it defaults to `server.devMode`. Explicit `false`
disables commands even in dev mode. A nonempty `playerIds` list restricts access
in either mode. An empty list permits everyone in dev mode and nobody in
production. Production use therefore requires both `enabled: true` and your
player UUID in the list. Use the `accountId` from `/auth/session` while signed in
(the same entity ID returned on game registration), not a display name or OIDC
subject. Slash commands and their replies are private and never broadcast as chat.
Unknown commands or arguments, such as `/reset someone`, do not change state.

## Running checks on a busy Linux host

Several worktrees can share one machine and one Git repository. On a small host, overlapping WebGL sessions and builds can slow browser actions enough to time out. Use a short, focused check while editing, then run the usual full validation before submitting.

- Check `nproc`, `uptime`, `free -h` and `vmstat 1 5` if tests suddenly slow down. Compare runnable tasks with CPU count. Look for low available memory and sustained swap traffic. Allocated swap alone does not show active memory pressure.
- For a Go iteration, narrow the package and test name. For example, `GOMAXPROCS=2 go test -p 2 ./server/game -run '^TestClientInterest'` bounds concurrency for this invocation. Let Go reuse its build and test caches unless you specifically need an uncached result.
- For a browser check, reuse one Chromium process with isolated contexts and close each page after use. Keep long-running servers outside the queue below.
- For large searches, start with filenames or counts and narrow by directory. For example, `git grep -l 'gameUpdate' -- client server` skips generated artifacts. Keep bulky logs in a temporary file and inspect the failing section before rerunning a command.

When several agents are active, they can voluntarily queue short, expensive commands across linked worktrees with util-linux `flock`. Run from the repository root. Each invocation holds the same lock while its command runs and returns that command's exit status.

```sh
lock="$(git rev-parse --path-format=absolute --git-common-dir)/webscape-check.lock"
flock --close "$lock" pnpm --dir client run build
flock --close "$lock" env GOMAXPROCS=2 go test -p 2 ./...
flock --close "$lock" sh -c 'cd client && node scripts/performance-check.mjs'
```

Pick the command relevant to the change. Only commands using the same lock queue together. Independent clones and unwrapped jobs still compete for resources. The lock file can remain after exit. Deleting it during a run can allow another command to start concurrently.
