# Boardform 2.3

A small Mac app for turning a whiteboard photo or typed outline into a saved, editable diagram. The board uses the 2:1 proportions of an 8 × 4 ft whiteboard.

## Work with an agent

Press **⌘K** or choose **Agent**. Boardform remembers whether you prefer Codex or Claude Code. Install and sign in to the client you choose. For Codex you can use the CLI bundled with the ChatGPT app. For Claude use Claude Code. Boardform also checks /opt/homebrew/bin, /usr/local/bin and ~/.local/bin. The editor, manual flow entry and local text recognition work without either client.

### Ask inside Boardform

Choose **Ask an agent**, write a request and press **⌘Return**. For a new diagram choose **New board** first. To work on a detail, select the shape or shapes before opening the agent. A useful first request is “Split the selected step into design and implementation. Keep the incoming arrows, reconnect both steps to the review and add two bullets to each.”

A request uses a new [Codex CLI run](https://developers.openai.com/codex/noninteractive/) or [Claude Code print run](https://code.claude.com/docs/en/cli-reference). Your provider receives your prompt, board title, structure, current selection, labels, notes, details, and style names. The source image, linked documents, reference fields and board history stay out of the board request. Anything you write in the prompt or diagram text is included. You can explicitly include the last request and reply on a follow-up. This short memory resets when you change boards or providers. Direct requests use your provider's account and allowance. Boardform has no separate AI account.

Switch between **Current** and **Proposed** to check a change, then choose **Apply changes**, **Revise** or **Discard**. Applying a proposal makes one undo step. Use **⌘Z** to restore the prior diagram. A question can return a text answer without any edits.

### Use an existing Codex or Claude Code session over MCP

1. Keep the app at a stable path. Choose **Agent → Connect MCP**. Copy the registration command for your client and run it once in Terminal. This registers the executable at its current path. Re-register if you move the app. See [Codex MCP](https://developers.openai.com/codex/mcp/) and [Claude Code MCP](https://code.claude.com/docs/en/mcp).
2. Start a session that has the Boardform tools available. A conversation already open before registration might need restarting. Choose **Share this board**, close the dialog and ask your agent to read the current board and propose changes. Boardform will bring up the same review screen. The agent can check acceptance with `board_status`.
3. For handwriting, open a photo in **Scan board → Agent**. Select **Share scan via MCP** and ask the connected agent to read the photograph with `board_photo` and return a proposal using `board_transcribe`. You do not need to share the current diagram to do this. The review is editable. Transcription ends photo sharing.
4. Select **Stop sharing board** or **Stop sharing photo** to revoke access. Sharing expires after 30 minutes from the last share action or when you change boards or close the app. Replacing the image, switching to local text or closing the scan also ends photo sharing.

The MCP bridge is local to this Mac. Sharing allows local clients in the same login session to access the shared content. It does not authenticate individual clients. Only share when you trust the software running on the Mac. Your chosen client can send content to its model provider. A board share covers the current drawing, including hidden items and notes, and excludes source images. A scan share includes the image and context. The app requires your approval before applying edits and does not give MCP clients general file, terminal, print or export access.

## Take a picture on your iPhone

Click **iPhone** in the Mac toolbar, or **From iPhone** inside Scan board. You can use two different ways to send a picture.

- **Continuity Camera**. When macOS offers **Take Photo**, choose it under your device. You can also use the system import command in the File menu. Take the photo on your phone, then tap **Use Photo**. Boardform opens the picture in scan review. Both devices need Wi-Fi and Bluetooth turned on and the same Apple Account with two-factor authentication. See [Apple’s setup guide](https://support.apple.com/en-us/102332).
- **QR code**. Choose **Connect with QR Code…** and click **Show QR code**. Put your devices on the same trusted private network. If asked, allow local network access for Boardform. Use the iPhone Camera app to scan the code and open the link. Tap **Take photo** or **Choose existing photo**. Confirming the photo sends it directly to the Mac. Wait for **Photo received**.

The QR option starts a temporary HTTP receiver on a private IPv4 address. Traffic is unencrypted. Avoid shared or public networks and use Continuity Camera for sensitive material. The code accepts one image up to 40 MB, closes on success or cancellation, and expires after three minutes. You can cancel the transfer from the Mac at any time. Client isolation on guest Wi-Fi can prevent a connection. A VPN or firewall can also block the transfer. The phone page serves only the photo picker. Saved boards are never available through it.

Photos arrive in review so you can confirm the transcription before creating a board. Existing diagrams stay intact. When capturing an 8 × 4 board, turn the phone sideways and include all four corners.

## Read a handwritten board

1. Choose **Scan board** and add an iPhone photo, drop or paste an image, or choose **Camera**. To retry a photo you already saved, open that board and choose **View source photo**. **Choose file** accepts images even if Finder cannot identify their type. Boardform checks the file contents and accepts images up to 60 MB. For portrait photos, it checks the direction of the writing locally and rotates only when at least four lines agree and account for at least three quarters of the votes. You can rotate or crop the image yourself before sending it.
2. The **Agent** tab opens first. Select your preferred reader. Add names, acronyms or a sentence about the diagram if useful. For instance, “The top box says AR. This is our invoice approval process.” Choose **Analyze with Codex** or **Analyze with Claude Code**. Boardform asks the model to read handwriting, shapes, arrowheads and bullet points together. A poor local text reading won't be included in the request.
3. Click the count marked **to check** to show only flagged readings. Click **Show all** to return. Click a label to see the corresponding area magnified. The highlight is an estimate. Use the expand button to inspect the whole picture. Check flagged words, select an alternative or type a correction, then confirm. You can change a shape, edit its notes, add missing steps and remove extras. Check even the unflagged readings. AI can misread or omit content.
4. Under **Connections**, check each arrow's endpoints, direction and label. Each shape has a number so two boxes can share the same name. Correcting a word keeps its links intact. Unconfirmed labels get a reminder in their details and uncertain arrows use dashed lines. To retry, expand **Context & reanalysis**. **Restore previous AI draft** brings back your last review in this window.
5. **Automatic** uses a system overview for architecture, named groups and dense scans. Short flows keep their sequence. You can also choose **System overview**, **Tidy flow**, **Follow photo positions** or **Shapes only** without sending the image again. Check **Diagram preview**, then choose **Create diagram**. A saved source opens with **Create new copy** so the existing board stays intact. The source review preserves the analysis as it was when you created the board. Later edits on the canvas belong to the drawing.
6. Drag shapes to rearrange them. Click one to edit its label, type, variation, optional line icon, size or bullet points. Hover to read the notes. Drag from a blue dot to another shape to connect them. Click an arrow to change its direction, endpoints, label, path or dash pattern. Undo works with ⌘Z.

### Double-check uncertain labels and arrows

**Analyze with Codex** automatically makes one additional request if the first reading flags a name or connection. Uncheck **Double-check uncertain labels and arrows** to skip it. The extra request uses your Codex allowance. Claude Code, local text, opening a saved source and receiving an MCP transcription never start this pass automatically.

Boardform takes up to 12 close-ups from the current photo, respecting your crop and rotation. Nearby readings share a view. For arrows it samples the span between the estimated endpoints and includes the full working image to follow bends and crossings. The second pass includes your context, a key of shape IDs, sections, positions and surrounding names, and the flagged connections. Boardform leaves disputed names and their suggested alternatives out of this key so Codex reads them independently. It leaves your notes and the rest of your library out of the request.

Expand **Codex cleared…** in review, then open a reading to inspect its close-up and the reason for the decision. Codex may confirm a reading without changing the text. A correction needs a relevant close-up, a clear result and a visual explanation. This does not guarantee accuracy. Unresolved items stay flagged. If Codex offers a different spelling but cannot confirm it, choose **Close-up** beside the label to accept that alternative. A missing or confidently misread shape can still need manual correction.

Use **Undo close-up changes** to revert the last successful pass in this review. If the check fails or you choose **Stop**, you can still edit and save the first reading. **Recheck flagged readings with Codex** runs just the close-up pass, including on saved source photos with a transcription. It skips labels and arrows you edited in the current review. Confirm your edits before saving. The saved board retains the updated readings and flags. The evidence panel and its undo history last only for this scan.

### System overview

The agent keeps major components as shapes and groups minor details, examples and action lists into notes. During review, click the section name or **Section** under a component to move it. Enter a shared name to group components, or clear the field to remove the grouping. A section with one member becomes a note. Use the minus sign on a section to collapse it on the canvas.

Boardform compares column layouts in photo order, checks label size and searches for paths around other shapes. Matching arrows in opposite directions become one two-headed link. A question mark flags an uncertain name. Dashed links need a direction or endpoint check. Uncertain arrow captions go into the starting shape’s notes and stay editable in the source review. Confirm the arrow to put the caption on the line. The automatic layout can still contain crossing wires. Check the preview before printing and use the poster option for especially dense boards.

### Photo privacy

Direct photo analysis starts when you choose **Analyze**, **Analyze again** or **Recheck flagged readings with Codex**. Boardform uses the same provider you selected for diagram editing. To work with an external MCP client instead, use the separate sharing control described above.

The request includes the working image, optional context and instructions to produce an editable diagram. Wide or tall images with an aspect ratio of at least 1.32 and a long edge of at least 1,200 pixels also include two overlapping close-ups. Boardform removes EXIF and IPTC headers from the request images. Everything visible in the selected photo, including the background, may be read. Crop sensitive material first or use **Local text**. Boardform removes its temporary request files when the analysis finishes. **Stop** cancels the local process. It cannot recall content already transmitted or reverse usage.

### Work offline

Choose **Local text** to run Apple Vision on your Mac. Its connection suggestions use the positions of labels. Switch tabs to compare drafts. To create a board without a photo, open **Scan board** and enter a flow directly.

For offline editing, type a flow below the photo. Use **Agent** on the canvas for natural language requests.

### Example flow

```text
Start → [Process|Slate] Research → Ready?
Ready? → Yes: Launch
- Publish the announcement
- Watch for feedback
Ready? → No: Revise
Revise → Research
Research: Interview customers | Compare alternatives
```

Repeated labels refer to the same shape. Arrows also accept -> or the word “then”. A question mark makes a decision. A plus sign with spaces on both sides branches a path. Use braces for a custom connection label, as in Review → {Approved} Publish. To distinguish two steps with the same name, initially give them different names and rename them in the editor.

### Shape first, variation second

Choose a **shape type** for what an item is. A type always has the same geometry. Use its **variation** for a distinction such as status, team or stage. In the Product launch example, Research, Design and Build are all processes. Their fills distinguish Discovery, Definition and Delivery. The legend updates as the diagram changes.

| Shape | Default type | Outline tag |
| --- | --- | --- |
| Circle | Idea | [idea] |
| Rectangle | Process | [process] |
| Diamond | Decision | [decision] |
| Hexagon | Feedback | [feedback] |
| Double border | Outcome | [outcome] |
| Parallelogram | Input / output | [data] |
| Wavy base | Document | [document] |
| Cylinder | Storage | [storage] |
| Capsule | Terminal | [terminal] |

Add a tag before a label to set a type explicitly. A vertical bar separates the type from the variation. For example, use `[Process|Sand] Draft → [Decision] Approved? → [Document|Sage] Contract`. The scanner also accepts your saved names. In scan review, choose a style for that diagram, including **Current board** to use the open board’s rules.

### Make a reusable style

Open **Styles** on the toolbar. Changes apply to the board when you press **Apply to board** and can be undone with ⌘Z.

1. **Shapes & variations** lets you rename a type and its eight variations. Choose fill and outline colors with the color picker or enter six-digit hex values. The radio button sets the default variation for new items. You can use “In review” for one rectangle color and give the same color another meaning for a diamond.
2. **Type defaults** controls the size, label treatment and outline shared by all variations of one type. Clear a numeric field to inherit its standard value.
3. **Typography & lines** sets the overall typeface, sizes, corner and elbow radii, line weights and legend. Turn on variation names inside shapes to make distinctions readable in grayscale. The starting style uses Helvetica Neue and nearly square corners.
4. **Saved styles** saves a named copy on this Mac. Check **Use this style for new boards and scans** to make it the default. Saving and setting a default take effect immediately. To reuse a style on an existing board, choose **Load**, review it and apply it. Saved styles are snapshots. Changing a board does not update other boards.

Switch between **Neutral tones** and **Monochrome** at the bottom of the canvas. Both keep your color definitions. Older boards open with their layout and content in place. Muted colors map to the neutral palette. The old outcome capsule becomes a double border so the capsule can represent a terminal.

### Precision editing

- Click a shape for its inspector. Press Enter or double-click to edit the label. Individual overrides take priority over type defaults, which take priority over the board. Use **Reset** under **Typography & outline** to return to the type defaults.
- Drag a **square corner** to scale the shape, text and outline together. The opposite corner stays put. Hold **Option** to scale from the center or **Shift** to stretch a single shape without scaling its type. **Escape** cancels the drag. The round dots are for connections.
- Set **Width** and **Height** directly in the 1440 × 720 canvas. These are the visible dimensions, including scale. A width of 260 stays 260 even on a half-scale shape. The agent uses the same units. Use **Scale %** to resize proportionally and **Reset size** to return to type defaults. Long labels shrink to fit inside the available space.
- Edits in the inspector update the diagram immediately. Press Return, Tab or click another item to finish a number. Undo and Redo restore the selection along with your edits. **Auto layout** keeps manual sizes, connector routes and line styles. Oversized shapes may need more room or a size reset.
- For multiple shapes, Shift-click to add to your selection and drag a corner. Width, height and spacing scale together. The selection percentage starts at 100% for each new selection. Press **1** to zoom to the selection, **0** to fit the board, or pinch on a trackpad. Zoom only changes the view.
- **Copy style**, **Paste style** and **Reset** under **Typography & outline** leave dimensions and scale alone. Explicit label size, line width and corner radius transfer in visible units. Variations transfer between shapes of the same type.
- Shift-click to select multiple shapes. **Select all** beside the shape type selects matching items. ⌘A selects all visible shapes. Move with the arrow keys or hold Shift to move ten units. You can align a selection or distribute three or more items evenly.
- Use **⌘D** to duplicate a selection. Use **⌘X**, **⌘C** and **⌘V** to cut, copy and paste within Boardform, even between boards. Select a container header to include all its contents. Internal connections and dependencies travel with the selection. Cutting removes attached connections to other shapes. You can undo the cut on the source board before switching boards.
- The diagram clipboard lasts until you quit Boardform or copy something else. Only a temporary identifier goes on the Mac clipboard. When the cursor is in a text field, normal text editing shortcuts apply.
- Click a line to edit endpoints, routing, arrowheads, pattern, width or elbow radius. **Reverse** swaps its endpoints and attachments. Connecting an existing pair in the same direction selects its line.
- In **Hover notes**, Return inserts a point below the current one. Shift-Return adds a line inside a point. Backspace on an empty point removes it. You can also edit points together with references in **Details & links**. Save the dialog to apply them together or cancel to leave the shape unchanged.
- Press **F** to view the board without editing controls. Drag to pan, hover over a shape or click its note badge for details. **Escape** closes the details and exits Focus mode on a second press.

### Working with larger diagrams

Try **Boardform → Templates → Release handoff** in the library. This makes a new, editable example, with three swimlanes, a nested subprocess, dependencies and a title block. The built-in templates are never changed by editing a board.

| Tool | How to use it |
| --- | --- |
| Layers | Press **L** or click the stacked layers. Choose a section, lane, group or subprocess. Drag an area on the canvas to enclose shapes. Clicking places a default-sized container. |
| Swimlanes | Choose **Create swimlanes** to turn up to six names into horizontal lanes. Existing shapes whose centers fall in a lane become members. |
| Groups | Shift-click several shapes and press **⌘G**. Use **Subprocess** in the inspector to create a collapsible process from the selection. |
| Nesting | Select a header. Use **Nest in group** or change **Inside** to choose its parent. The parent determines what moves and collapses together. Dragging a shape into another container also changes membership. |
| Moving and sizing | Drag a header to move everything inside. Drag a group corner to scale its contents, including nested groups. Enter width or height to change just the frame. Other containers have a lower-right handle for the frame. **Fit contents** wraps its direct children. **Ungroup** releases them intact. |
| Drill down | Click the minus or plus on a container to collapse or expand it. External arrows follow the collapsed block. Choose **Layers → Board outline** to find a hidden item, reveal it, or expand all. |
| Precision | The ruler beside Zoom controls magnetic snapping, guides, spacing and units. **R** toggles rulers. Hold **Option** to drag freely. One whiteboard inch corresponds to 15 units on this canvas. |
| Connectors | Drag from a connection point or press **C** and click two shapes. Select the line to set the sides and endpoint positions from 15% to 85%. Automatic and vertical paths also accept a split position. |
| Details | Hover over a shape, then click the note badge. Use **Details & links** in the inspector to add descriptions, references, dependencies and a linked diagram. Reference URLs open in your browser only when clicked. |

The routing engine checks shape boundaries and looks for open horizontal and vertical paths. It shares a split for compatible branches. Overlapping shapes, tight gaps and very dense boards can still need manual adjustment. Direct lines and manual loop routes preserve your chosen geometry. On a structured board, Auto layout arranges the contents of the innermost expanded containers, leaving the surrounding groups and ungrouped items in place.

Dependencies are separate from drawn arrows. The item view shows both **Depends on** and **Required by**. Click a listed shape to select it. Follow a linked board and use the back arrow by its title to return. Links refer to local board IDs and can be unavailable on another Mac.

### Projects, templates and recovery

Open **My boards** with ⌘O. Create a project, select it and click **+** to add folders. Open the menu on a board thumbnail to move or favorite it. A project includes the boards in its nested folders. Removing a folder moves its contents up one level. Deleting a board also deletes its photo and history.

Use the board title menu to **Save as template**. A template preserves the drawing, style, notes, dependencies and references. It omits the source photo, scan instructions, title block and links to other boards. It stays local to this Mac.

Choose **Version history** from the board title menu. Save a named version at a milestone. Preview a version before restoring, or open a separate copy. Restore keeps the original photo and is undoable. Automatic checkpoints preserve the previous saved state on the first edit after opening and at most once per ten minutes during continued editing. The latest 15 automatic checkpoints and all named versions are retained until removed. Export an editable copy for an independent backup.



### Save and print

Click the Boardform logo or use ⌘O to open your library. Choose the board name for settings, renaming or duplication. **Export** offers an editable JSON file, SVG and a 4800 × 2400 PNG. JSON includes the saved photo, description, notes and any saved photo analysis and context. Treat it as private. Images and PDFs omit the photo. Export your own backups before removing boards.

Use ⌘P for single-sheet printing, tiled posters, and vector PDFs. Select Letter, A4, Tabloid or A3, then choose matching paper in the system dialog. Choose a one-off print color mode or enable **Label variations in shapes** without changing the board. Select **Append notes & references** for a full appendix, including details for shapes inside collapsed containers. The diagram itself prints in its current expanded or collapsed state. Enable **Include title block** to add the project, drawing number, revision, issue date, author and sheet count. Choose **Save to board** to retain these fields or edit them just for the current print job. To turn off a saved block, uncheck **Include title block** and choose **Keep title block off**. Changing print settings keeps your preview page where possible. Posters have trim marks and row/column labels. Keep the scale the same across all sheets. The 8 × 4 ft setting describes the canvas proportions. The paper selection and tile count determine actual print size.

## Local storage and limitations

The native app stores a separate JSON file per board in ~/Library/Application Support/Boardform/Boards/. Beside them, workspace.json stores projects, favorites, templates, the dot grid preference and precision settings. Each version history lives in its own versions-<board ID>.json file. Saved styles live in styles.json. Back up the entire Boards folder to preserve the library and its history. The working photo is a resized JPEG, up to 3600 pixels on its longer side. Keep the original photo elsewhere if you need the original resolution. The local editor, printing and Local text work without a Boardform account or developer key. Online reading uses the selected agent account. Only the optional QR transfer starts a local listener. Camera access is requested only when using the camera.

For dense boards, work in sections. Agent photo review accepts up to 100 shapes and 350 connections per scan. Local text considers up to 80 labels. A complex diagram can need manual arrangement or routing.

## Source and build

Built locally for Apple silicon with Swift, AppKit, Vision, WebKit and PDFKit. Build with the macOS 26 SDK, Swift command line tools and the system codesign utility. The build targets macOS 14 or later. No package install or bundler is needed.

```sh
./build.sh
open ./Boardform.app
```

The build script also accepts a destination ending in .app. It signs the application locally. It is intended for personal use and has no Developer ID notarization. Run ./tests/check.sh for isolated native tests using synthetic boards in regular and minimum-size windows. The test uses a private pasteboard and a loopback-only network connection to exercise both image paths. The suite uses a real second process for MCP, plus Python 3 fixtures for both provider CLIs. The test does not call a live model, send a printer job or open existing boards.

- main.swift handles the window, file bridge, OCR, system printing, and vector PDF generation.
- BoardStorage.swift serializes library reads and atomic saves off the main thread.
- ui/transform.js measures selections and handles proportional scaling and stretching.
- Capture.swift implements Continuity Camera and the iPhone menu.
- Transfer.swift and ui/phone.html handle the one-time Wi-Fi receiver and mobile sender.
- AgentRunner.swift runs the selected client for direct prompts, image attachments, timeouts and cancellation.
- BoardBridge.swift handles MCP standard input and output, local message delivery and tool discovery.
- ui/agent.js manages sharing and review. ui/operations.js validates edits on a copy. ui/edit-schema.json defines the edit language.
- ui/overview.js groups system components, compares layout options and assigns connector ports.
- ui/vision.js, ui/vision.css and ui/photo-schema.json define the structured photo review, close-ups, corrections and diagram conversion.
- ui/recheck.js plans close-ups, validates targeted corrections against ui/check-schema.json and manages close-up review and undo. AgentRunner.swift crops the working image and invokes the selected client.
- ui/clipboard.js handles selection copies, nested groups and internal links.
- ui/model.js defines the board data, standardized types and layout.
- ui/styles.js defines the palette, saved styles, inheritance and upgrades for older boards.
- ui/inspector.js handles property editing, the style dialog and multi-selection.
- ui/scan.js handles camera, crop, photo suggestions, outline parsing and review.
- ui/art.js and ui/diagram.js draw text, shapes, optional symbols, keys and paths.
- ui/app.js handles the library, editing, history, and gestures.
- ui/precision.js handles rulers, measurements and magnetic alignment.
- ui/layers.js manages containment, visibility and structure editing.
- ui/routes.js handles port geometry, branching and obstacle avoidance.
- ui/details.js manages expanded notes, references and dependencies.
- ui/workspace.js manages projects, templates and revision history.
- ui/print.js and ui/sheets.js generate sheets, title blocks, templates and notes.
- ui/icons.js contains a subset of Lucide, with its license in ui/Lucide-LICENSE.txt.
