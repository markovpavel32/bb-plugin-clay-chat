# Clay Chat

Fold the composer while reading and see a loading placeholder when switching between conversations.

![BB preview with demo threads](./screenshots/dark.jpg)

## Installation

Add the marketplace once, then install the plugin.

```sh
bb marketplace add git:github.com/markovpavel32/bb-plugins@main
bb plugin install clay-chat@pavel-plugins
```

Keep the conversation in view as you scroll through history. Focus the editor to write again. Plugin settings let you control compact sizing and automatic collapse separately.

Right-click the Send button on desktop (or long-press it on touch screens) to open BB's native send options menu (`Queue`, `Save draft...`, `Send later...`), including when a theme such as Ryadom Clay hides the chevron trigger.

During a thread switch, a placeholder covers the previous messages while the new conversation loads. It clears when the timeline is ready, on an error, or after a timeout. The placeholder does not change network speed.

Disable Compact Prompt Form and Space Scope before using this plugin. The screenshots use Ryadom Clay and Clay Sidebar, both optional.

Requires BB 0.52 or later. No additional paid service is required.

## Development

Use BB 0.52 and the matching plugin SDK. Run `npm ci`, `npm run typecheck` and `bb plugin build`. Screenshots use demonstration data.
