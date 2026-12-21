# Boardform

A Mac diagram editor for turning whiteboard photos into editable, printable diagrams. Use the canvas on its own, ask Codex or Claude Code for changes, or connect your own agent through the built-in MCP server.

![Boardform showing a product launch with a review loop, process variations and a shape key](docs/editor.png)

## Run on your Mac

Boardform targets Apple silicon and macOS 14 or later. Build from source with the Xcode Command Line Tools. The current build was tested with the macOS 26 SDK. No package install, web server or JavaScript bundler is needed.

```sh
git clone https://github.com/RiddleMeThis3/boardform.git
cd boardform
./build.sh
open ./Boardform.app
```

The first launch opens an editable example. Use **⌘N** for a blank board. The build script produces a locally signed app. It does not install anything into Applications.

## Work the way you draw

- **Capture** your board from an iPhone, a Mac camera, a file or the clipboard. Crop out the room, add unfamiliar names, then choose an agent or local text recognition.
- **Arrange** system maps automatically. The agent groups smaller details into notes. Boardform builds collapsible sections, checks label size and routes links around shapes. Choose **Tidy flow** or **Follow photo positions** to compare layouts from the same scan.
- **Review** handwritten labels against the photo. When a direct Codex scan flags words or connections, Boardform automatically requests a second look at just those items. Expand the result to see the evidence, inspect a close-up or undo changes.
- **Edit** shapes, notes, branches, swimlanes and dependencies. Change a shape's meaning independently of its color variation. Hover for notes, click for details.
- **Reuse** a group with ⌘D, or copy and paste it between boards with ⌘C and ⌘V. Nested items, internal connections and dependencies stay together.
- **Resize** from a square corner or enter exact dimensions in the inspector. Shift stretches a shape and Option scales from the center. Select several shapes to scale them together. Press **1** to zoom to the selection and **0** to fit the board.
- **Print** the 2:1 canvas on one sheet or across a tiled poster. Export editable JSON, SVG, PNG or PDF. The [guide](GUIDE.md) covers precision controls, styles, version history, scanning and printing.

## Bring your agent

**Inside Boardform** press **⌘K**, select the installed client and describe what you want. Try “Move the implementation details into notes and mark the decision branches Yes and No.” Each direct request runs the selected client using its own sign-in and allowance. This starts a fresh request. Use the last-exchange checkbox to include the previous request and reply.

The optional clients are [Codex](https://developers.openai.com/codex/cli/reference/) and [Claude Code](https://code.claude.com/docs/en/cli-reference). Local editing and Apple Vision text detection work without a model account.

![Review of a sample proposal with current and proposed views](docs/review.png)

**From a chat or terminal** choose **Agent → Connect MCP**. Copy and run the command shown there for your installation. Start a session with the Boardform tools, choose **Share this board**, then ask the agent to read the board and propose edits. Register the server again if you move the app. An MCP session uses the agent in your client.

| MCP tool | What it does |
| --- | --- |
| `board_read` | Returns the shared board's structure, labels, notes, selection and revision. |
| `board_propose` | Stages edits against that revision for review in the app. |
| `board_status` | Reports review and sharing status. |
| `board_photo` | Returns the separately shared scan, context and scan ID. |
| `board_transcribe` | Puts a proposed transcription in scan review and ends photo sharing. |

Both paths use the same [edit contract](ui/edit-schema.json), [photo contract](ui/photo-schema.json) and review controls. Compare **Current** and **Proposed**, then apply or discard. One **⌘Z** reverses a whole accepted proposal. A stale or invalid change set leaves the drawing untouched.

## Privacy

Boards live in `~/Library/Application Support/Boardform/Boards/`. They can include photos and notes. Treat editable JSON exports as private.

- Sending an in-app request shares the diagram and notes with the selected provider. Direct photo analysis sends the working image, context and, for wide or tall images at least 1,200 pixels on the long edge, overlapping close-ups. With **Double-check uncertain labels and arrows** enabled (the default), a flagged Codex scan uses one extra request. It includes the working photo, targeted close-ups, context, a shape location key and the flagged readings. Turn this off before analyzing to skip it. Use **Local text** for offline scanning.
- MCP sharing is off by default. It uses standard input and output and a local macOS message port. While enabled, other local clients in your login session can request the shared content. Clients may forward it to their own providers. Sharing ends when you switch boards, quit, stop sharing or reach the 30-minute limit. A board share does not grant photo access.
- The optional iPhone QR receiver uses a short-lived, unencrypted HTTP link. Use only on trusted Wi-Fi. See the [guide](GUIDE.md) for Continuity Camera and other options.

## Development

Run `./tests/check.sh` with Python 3 installed. It builds an isolated native test app, starts a second process to exercise MCP, uses local fixtures for both provider CLIs, and tests scan review, close-up targeting, cancellation, the loopback phone receiver, persistence and exports. The tests cover canvas gestures, clipboard operations, styles, layers, the library and every paper size and tile count. They exercise regular and minimum-size windows and relaunch the app to verify a saved drawing. Camera frames and external handoffs are simulated. The tests create files locally and never send a printer job. The suite does not invoke paid models or open your library. The screenshots use the built-in example and a sample response.

The app is Swift, AppKit and WebKit. Start in [main.swift](main.swift) for the native shell, [BoardBridge.swift](BoardBridge.swift) for MCP, [AgentRunner.swift](AgentRunner.swift) for provider adapters and [ui/operations.js](ui/operations.js) for edit validation. Please use synthetic boards in bug reports and tests.

## License

[MIT](LICENSE). The bundled Lucide icons retain their [upstream notices](ui/Lucide-LICENSE.txt).
