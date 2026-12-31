# Groundly website

The public website of [Groundly](https://github.com/paulhondola/groundly): a pre-rendered SvelteKit project that builds to static files any static host can serve. Everything runs on [Bun](https://bun.com), and nothing else has to be installed.

```bash
bun install
bun run dev           # then open http://localhost:5173/
bun run build         # static files in build/; BASE_PATH=/name for a sub-folder
bun run lint && bun run format:check && bun run typecheck
bun run format        # formats every file
bun run test          # unit tests
```

The browser tests open the built site, at the root and under `/groundly-web/`:

```bash
bunx --bun playwright install --only-shell chromium   # once
bun run build:test
bun run test:browser
```

Bun formats, lints and runs the tests. It doesn't check types inside Svelte components yet, so `typecheck` uses `svelte-check` for those, and it lints them only while `oxlint` is installed.

| Folder                 | What it holds                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/*.ts`         | Small shared functions, the list of pages, where a story is and what a pinned scene is                                                                                                                                                                                                                                                                                                                   |
| `src/app.css`          | The theme, element rules and the classes components share                                                                                                                                                                                                                                                                                                                                                |
| `src/routes/`          | The pages: `/`, `/research`, `/engineering` and `/swarm`                                                                                                                                                                                                                                                                                                                                                 |
| `src/lib/study/`       | The practice question and its slide                                                                                                                                                                                                                                                                                                                                                                      |
| `src/lib/research/`    | The research page's sections, in `sections/`, its scroll scene, demos, charts and measured numbers                                                                                                                                                                                                                                                                                                       |
| `src/lib/engineering/` | The engineering page's two scroll scenes and its section on Core's modules                                                                                                                                                                                                                                                                                                                               |
| `src/lib/components/`  | What the pages share: the top bar, scroll stories, pinned scenes and the command block                                                                                                                                                                                                                                                                                                                   |
| `src/lib/swarm/`       | The dot swarm, and how a page hands its dots to the next. Its objects are catalogued in [docs/design/swarm](docs/design/swarm/README.md)                                                                                                                                                                                                                                                                 |
| `src/service-worker/`  | Saves the pages and their files in the browser on the first visit, so that changing pages needs no network                                                                                                                                                                                                                                                                                               |
| `recorded/`            | What the hand-written site at Groundly's commit `a21feea` drew and computed, brought up to date where a drawing changed on purpose, and `trace.js`, which sums up a scene drawing. Tests compare the site with it                                                                                                                                                                                        |
| `static/`              | Copied into the build as it is: `sitemap.xml`; `llms.txt`, which tells AI agents about Groundly; `share.png`, the picture chats show for a link; `apple-touch-icon.png`, `mark.svg` and `grain.png`; and `fonts/`, which holds Geist and Geist Mono, and Dune Rise for the name and the opening and closing titles. The three fonts are under the SIL Open Font License, with a licence file beside them |

## Publishing

A push to `main` publishes the site to GitHub Pages once every check passes, through `.github/workflows/site.yml`. It can also be started by hand from the Actions tab. The repository's Pages source must be set to GitHub Actions. Each Monday, `links.yml` checks that the documents `static/llms.txt` names still exist in Groundly's repository.

Browsers keep a copy of the site, so a returning visitor's first page after a publish can still be the old one. Their next one is new, once the update has downloaded. If that copy ever causes trouble, replace everything in `src/service-worker/index.ts` with `import "./retire.ts";` and publish, and delete `tests/saved-copy.spec.ts` in the same commit: each browser then removes its copy.

## The address

The permanent address is https://paulhondola.github.io/groundly-web/, and the thesis prints that one. GitHub forwards it to a domain that is connected in the repository's Pages settings.

`SITE` in `src/lib/pages.ts`, `static/sitemap.xml`, `static/llms.txt` and `SITE` in `tests/crawlers.spec.ts` name the address the site has now. The build gets its folder from GitHub.

To give up a domain, in this order, starting well before it expires:

1. Publish the worker that removes the saved copy, as described above. A browser can't update the copy of a domain that is gone.
2. Wait at least a month, so that returning visitors get it.
3. Change the address in those four files to the permanent one.
4. Remove the domain in the Pages settings, and publish again.
5. Remove its DNS records, and only then let it expire.

## Changing things

| To change                                                                        | Edit                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A practice question                                                              | `src/lib/study/practice.ts`                                                                                                                                                                                                                                                                   |
| A measured number, its source link, or a sentence that spells a number as a word | `src/lib/research/results.ts`                                                                                                                                                                                                                                                                 |
| The commit that links to the source code show                                    | `src/lib/source.ts`. Check that every linked file still says what the page says                                                                                                                                                                                                               |
| A command in the block that closes each page                                     | `src/lib/components/Commands.svelte`                                                                                                                                                                                                                                                          |
| A Planned label, once the feature ships                                          | Search `src/` for `planned` and "once"; the version note is in `src/lib/components/Start.svelte`                                                                                                                                                                                              |
| How a component looks                                                            | The `.css` file beside it. `<style src>` in the component loads it through a step in `vite.config.ts`, and its rules apply to that component only, except inside `:global`                                                                                                                    |
| A colour                                                                         | `@theme` in `src/app.css`. A colour used in more than one place has a name there; canvas drawings read it through `src/lib/theme.ts`. `src/app.html` repeats `bg` for the browser's own bar                                                                                                   |
| A dot object                                                                     | `src/lib/swarm/objects/`, one file each. [docs/design/swarm](docs/design/swarm/README.md) says how to add one                                                                                                                                                                                 |
| A page's address, or the list of pages                                           | `src/lib/pages.ts`, the links in `src/lib/components/TopBar.svelte`, `static/sitemap.xml` and `static/llms.txt`; `tests/crawlers.spec.ts` compares them                                                                                                                                       |
| What AI agents read about Groundly                                               | `static/llms.txt`. Update it with the Planned labels and the commands                                                                                                                                                                                                                         |
| The picture shown for a shared link                                              | `static/share.png`, and `IMAGE` in `src/lib/components/SitePage.svelte`, which describes it. It is a screenshot, at twice the size, of a 600 by 315 page with the name in Dune Rise, one line in Geist and the book from `src/lib/swarm/objects/book.ts`, drawn by `Swarm` with `still: true` |

Some tests hold what the site says and draws today, so a deliberate change fails them. The tests in `tests/` repeat some text, the commands among them. Tests also compare the dot objects (their shapes, names and order), the pinned scenes, and the OCR and ranking demos with `recorded/`. When you change a pinned scene on purpose, look at it, run `bun recorded/update.js`, and commit the new recording with it. The hand-written site is gone, so nothing records the rest again: change the matching entry or expectation by hand, or remove it, in the same commit.

The course, slide and past answers in the practice question are invented, and so are the slide and the ranked pages in the research demos.
