/** Lets `bun test` load Svelte components, as the server draws them. */
import { plugin } from "bun";
import { mock } from "bun:test";
import { compile } from "svelte/compiler";

plugin({
  name: "svelte",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
      contents: compile(await Bun.file(path).text(), { filename: path, generate: "server" }).js
        .code,
      loader: "ts",
    }));
  },
});

// SvelteKit makes this module only while it builds.
void mock.module("$app/paths", () => ({ asset: (file: string) => file }));
