import Cocoa
import ImageIO
import PDFKit
import UniformTypeIdentifiers
import Vision
import WebKit

enum BoardError: Error, LocalizedError {
  case problem(String)
  var errorDescription: String? {
    if case .problem(let msg) = self { return msg }
    return nil
  }
}
func selectedPhoto(_ url: URL) throws -> Data {
  let info = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
  guard info.isRegularFile == true, let size = info.fileSize, size <= 60_000_000 else {
    throw BoardError.problem("Choose an image file smaller than 60 MB.")
  }
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let type = CGImageSourceGetType(source), UTType(type as String)?.conforms(to: .image) == true
  else { throw BoardError.problem("This file isn’t a readable image. Choose a JPEG, HEIC or PNG.") }
  return try jpeg(source).1
}
func jpeg(_ source: CGImageSource, size: Int = 3600) throws -> (CGImage, Data) {
  let options: [CFString: Any] = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: size,
  ]
  guard let img = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
    throw BoardError.problem("Cannot open this image. Try a JPEG or PNG.")
  }
  let bitmap = NSBitmapImageRep(cgImage: img)
  guard let data = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.89])
  else { throw BoardError.problem("Cannot encode this image.") }
  return (img, data)
}
// Vision reports the direction of the text baseline even on sideways pages.
// Stay conservative for portrait diagrams and mixed-direction annotations.
func photoTurn(_ data: Data) -> Int {
  guard let source = CGImageSourceCreateWithData(data as CFData, nil),
    let (image, _) = try? jpeg(source, size: 1440) else { return 0 }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  do { try VNImageRequestHandler(cgImage: image).perform([request]) } catch { return 0 }
  var votes = [Int: Int]()
  for box in request.results ?? [] {
    guard let line = box.topCandidates(1).first, line.string.count >= 3 else { continue }
    let dx = (box.topRight.x - box.topLeft.x) * CGFloat(image.width)
    let dy = (box.topRight.y - box.topLeft.y) * CGFloat(image.height)
    let turn = abs(dy) > 2 * abs(dx) ? (dy > 0 ? 1 : -1) : 0
    votes[turn, default: 0] += 1
  }
  return dominantTurn(votes)
}
func dominantTurn(_ votes: [Int: Int]) -> Int {
  for turn in [-1, 1] {
    let n = votes[turn, default: 0]
    if n >= 4 && 4 * n >= 3 * votes.values.reduce(0, +) { return turn }
  }
  return 0
}
func readText(_ image: CGImage) throws -> [[String: Any]] {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  request.automaticallyDetectsLanguage = true
  request.minimumTextHeight = 0.009
  try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
  return (request.results ?? []).compactMap { item in
    let choices = item.topCandidates(3)
    guard let best = choices.first else { return nil }
    let r = item.boundingBox
    return [
      "label": best.string, "confidence": Double(best.confidence), "x": r.midX, "y": 1 - r.midY,
      "w": r.width, "h": r.height, "alternatives": choices.dropFirst().map { $0.string },
    ]
  }
}
@MainActor
final class PDFMaker: NSObject, WKNavigationDelegate {
  let renderer: WKWebView
  var ready: CheckedContinuation<Void, Error>?
  init(w: CGFloat, h: CGFloat) {
    let config = WKWebViewConfiguration()
    config.defaultWebpagePreferences.allowsContentJavaScript = false
    renderer = WKWebView(frame: CGRect(x: 0, y: 0, width: w, height: h), configuration: config)
    super.init()
    renderer.navigationDelegate = self
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    ready?.resume()
    ready = nil
  }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    ready?.resume(throwing: error)
    ready = nil
  }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    ready?.resume(throwing: error)
    ready = nil
  }
  func build(_ pages: [String]) async throws -> PDFDocument {
    let doc = PDFDocument()
    for page in pages {
      try await withCheckedThrowingContinuation { continuation in
        ready = continuation
        renderer.loadHTMLString(
          "<!doctype html><meta charset=utf-8><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none';style-src 'unsafe-inline'\"><style>*{box-sizing:border-box}body{margin:0;background:white;overflow:hidden}svg{display:block}</style>"
            + page, baseURL: nil)
      }
      let config = WKPDFConfiguration()
      config.rect = renderer.bounds
      let data = try await renderer.pdf(configuration: config)
      guard let pdf = PDFDocument(data: data), let result = pdf.page(at: 0) else {
        throw BoardError.problem("Unable to draw page.")
      }
      doc.insert(result, at: doc.pageCount)
    }
    return doc
  }
}

@MainActor
final class BoardApp: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply,
  WKUIDelegate, WKNavigationDelegate, NSWindowDelegate
{
  var window: NSWindow!
  var web: BoardView!
  var dataDir: URL!
  var allowClose = false
  var checkingClose = false
  var transfer: PhotoTransfer?
  let reader = AgentRunner()
  let boardBridge = BoardBridge()
  let storage = BoardStorage()
  private let selectionType = NSPasteboard.PasteboardType("local.boardform.editor.selection")
  #if QA
    private let selectionBoard = NSPasteboard.withUniqueName()
  #else
    private let selectionBoard = NSPasteboard.general
  #endif
  func applicationDidFinishLaunching(_ note: Notification) {
    do {
      #if QA
        dataDir = URL(
          fileURLWithPath: ProcessInfo.processInfo.environment["BOARD_DIR"]!, isDirectory: true)
      #else
        dataDir = try FileManager.default.url(
          for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
        ).appendingPathComponent("Boardform/Boards", isDirectory: true)
      #endif
      try FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
    } catch {
      NSAlert(error: error).runModal()
      NSApp.terminate(nil)
      return
    }
    let root = NSMenu()
    func menu(_ title: String, _ items: [(String, Selector, String)]) {
      let base = root.addItem(withTitle: title, action: nil, keyEquivalent: "")
      let submenu = NSMenu(title: title)
      base.submenu = submenu
      for (text, sel, key) in items {
        let m = submenu.addItem(withTitle: text, action: sel, keyEquivalent: key)
        if [#selector(jsAction(_:)), #selector(editAction(_:)), #selector(quit)].contains(sel) { m.target = self }
      }
    }
    let j = #selector(jsAction(_:))
    menu(
      "Boardform",
      [
        ("About Boardform", #selector(NSApp.orderFrontStandardAboutPanel(_:)), ""),
        ("Hide Boardform", #selector(NSApp.hide(_:)), "h"),
        ("Quit Boardform", #selector(quit), "q"),
      ])
    menu(
      "File",
      [
        ("New Board", j, "n"), ("My Boards", j, "o"), ("Scan Board…", j, "i"), ("Save", j, "s"),
        ("Print…", j, "p"), ("Close", #selector(NSWindow.performClose(_:)), "w"),
      ])
    menu(
      "Edit",
      [
        ("Undo", j, "z"), ("Redo", j, "Z"), ("Cut", #selector(editAction(_:)), "x"),
        ("Copy", #selector(editAction(_:)), "c"), ("Paste", #selector(editAction(_:)), "v"),
        ("Select All", j, "a"),
      ])
    menu(
      "View",
      [
        ("Boardform Agent…", j, "k"), ("Fit Board", j, "0"), ("Zoom In", j, "="),
        ("Zoom Out", j, "-"), ("Focus Mode", j, "f"),
        ("Toggle Full Screen", #selector(NSWindow.toggleFullScreen(_:)), ""),
      ])
    menu(
      "Window",
      [
        ("Minimize", #selector(NSWindow.miniaturize(_:)), "m"),
        ("Zoom", #selector(NSWindow.zoom(_:)), ""),
      ])
    menu("Help", [("Boardform Help", j, "?")])
    if let file = root.item(at: 1)?.submenu {
      BoardView.installCapture(in: file, at: 3)
      file.insertItem(.separator(), at: 4)
    }
    NSApp.mainMenu = root
    let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1400, height: 900)
    window = NSWindow(
      contentRect: CGRect(
        x: 0, y: 0, width: min(1480, screen.width - 42), height: min(910, screen.height - 65)),
      styleMask: [.titled, .closable, .resizable, .miniaturizable, .fullSizeContentView],
      backing: .buffered, defer: false)
    window.title = "Boardform"
    window.titlebarAppearsTransparent = true
    window.titleVisibility = .hidden
    window.minSize = NSSize(width: 900, height: 620)
    #if QA
      if ProcessInfo.processInfo.environment["BOARD_TEST_COMPACT"] == "1" {
        window.setContentSize(window.minSize)
      }
    #endif
    window.delegate = self
    window.center()
    let conf = WKWebViewConfiguration()
    conf.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "boardform")
    conf.mediaTypesRequiringUserActionForPlayback = []
    conf.preferences.isElementFullscreenEnabled = true
    web = BoardView(frame: window.contentView!.bounds, configuration: conf)
    web.autoresizingMask = [.width, .height]
    web.uiDelegate = self
    web.navigationDelegate = self
    window.contentView!.addSubview(web)
    if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "ui") {
      web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }
    #if !QA
      window.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
    #endif
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let url = action.request.url
    decisionHandler(
      url?.isFileURL == true && url?.lastPathComponent == "index.html" ? .allow : .cancel)
  }
  // Keep the file chooser in its own AppKit modal session. When hosted as a
  // WebKit window sheet it can display a selection with its Open action disabled.
  private func chooseFile(_ panel: NSOpenPanel) -> URL? {
    panel.canChooseFiles = true
    panel.canChooseDirectories = false
    panel.allowsMultipleSelection = false
    panel.resolvesAliases = true
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
    return panel.runModal() == .OK ? panel.url : nil
  }
  func webView(
    _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void
  ) {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.image, .json]
    completionHandler(chooseFile(panel).map { [$0] })
  }
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    decisionHandler(frame.isMainFrame && type == .camera ? .grant : .deny)
  }
  @objc func editAction(_ item: NSMenuItem) {
    let selectors = ["Cut": #selector(NSText.cut(_:)), "Copy": #selector(NSText.copy(_:)),
                     "Paste": #selector(NSText.paste(_:))]
    guard let selector = selectors[item.title] else { return }
    guard window.isKeyWindow else {
      NSApp.sendAction(selector, to: nil, from: item)
      return
    }
    web.callAsyncJavaScript("return await editSelection(command)",
      arguments: ["command": item.title.lowercased()], in: nil, in: .page
    ) { result in
      // Leave text editing, image paste and system panels to the responder chain.
      if case .success(let value) = result, value as? Bool == false {
        NSApp.sendAction(selector, to: nil, from: item)
      }
    }
  }
  @objc func jsAction(_ item: NSMenuItem) {
    let actions = [
      "Boardform Agent…": "agent", "Select All": "all", "New Board": "new", "My Boards": "library",
      "Save": "save", "Print…": "print", "Scan Board…": "scan", "Undo": "undo", "Redo": "redo",
      "Fit Board": "fit", "Zoom In": "plus", "Zoom Out": "minus", "Focus Mode": "focus",
      "Boardform Help": "help",
    ]
    if let a = actions[item.title] { web.evaluateJavaScript("nativeMenu('\(a)')") }
  }
  @objc func quit() { window.performClose(nil) }
  private func confirmSaved(_ complete: @escaping (Bool) -> Void) {
    checkingClose = true
    web.callAsyncJavaScript(
      "return !window.appReady || await flushEdits()", arguments: [:], in: nil, in: .page
    ) { result in
      self.checkingClose = false
      switch result {
      case .success(let ok):
        self.allowClose = (ok as? Bool) == true
      case .failure(let error):
        NSAlert(error: error).runModal()
      }
      complete(self.allowClose)
    }
  }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    if allowClose { return true }
    if !checkingClose {
      confirmSaved { ok in if ok { sender.close() } }
    }
    return false
  }
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    #if QA
      return .terminateNow
    #else
      guard !allowClose, web != nil else { return .terminateNow }
      guard !checkingClose else { return .terminateCancel }
      confirmSaved { ok in sender.reply(toApplicationShouldTerminate: ok) }
      return .terminateLater
    #endif
  }
  func windowWillClose(_ notification: Notification) {
    boardBridge.close()
    reader.stop(closing: true)
    transfer?.stop()
    transfer = nil
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func boardFile(_ id: String) throws -> URL {
    guard UUID(uuidString: id) != nil else { throw BoardError.problem("Invalid board identifier.") }
    return dataDir.appendingPathComponent(id + ".json")
  }
  func saveData(_ data: Data, _ name: String) async throws -> Bool {
    #if QA
      try data.write(to: dataDir.appendingPathComponent(name))
      return true
    #else
      let picker = NSSavePanel()
      picker.nameFieldStringValue = name
      picker.canCreateDirectories = true
      if let type = UTType(filenameExtension: (name as NSString).pathExtension) {
        picker.allowedContentTypes = [type]
      }
      let response = await picker.beginSheetModal(for: window)
      guard response == .OK, let url = picker.url else { return false }
      try data.write(to: url, options: .atomic)
      return true
    #endif
  }
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, let d = message.body as? [String: Any],
      let op = d["op"] as? String
    else {
      replyHandler(nil, "Invalid command")
      return
    }
    let id = d["id"] as? String ?? ""
    let name = d["name"] as? String ?? "Boardform"
    Task {
      do {
        switch op {
        case "beginTransfer":
          transfer?.stop()
          let current = try PhotoTransfer()
          transfer = current
          current.onPhoto = { [weak self] data in
            self?.transfer = nil
            self?.web.callAsyncJavaScript(
              "await receiveCapture(photo)", arguments: ["photo": data], in: nil, in: .page,
              completionHandler: nil)
          }
          current.onEnd = { [weak self] message in
            self?.transfer = nil
            self?.web.callAsyncJavaScript(
              "endTransfer(reason)", arguments: ["reason": message], in: nil, in: .page,
              completionHandler: nil)
          }
          replyHandler(try await current.start(), nil)
        case "endTransfer":
          transfer?.stop()
          transfer = nil
          replyHandler(true, nil)
        case "iphone":
          let x = d["x"] as? CGFloat ?? 72
          let y = d["y"] as? CGFloat ?? 56
          replyHandler(true, nil)
          DispatchQueue.main.async { [weak self] in self?.web.showDeviceMenu(x: x, y: y) }
        #if QA
          case "testTransfer":
            guard let path = d["address"] as? String, let url = URL(string: path),
              url.host == "127.0.0.1",
              let qr = d["code"] as? String,
              let bytes = Data(base64Encoded: String(qr.split(separator: ",").last ?? "")),
              let jpeg = d["image"] as? String, let payload = Data(base64Encoded: jpeg)
            else { throw BoardError.problem("Bad test configuration") }
            let request = VNDetectBarcodesRequest()
            request.symbologies = [.qr]
            try VNImageRequestHandler(data: bytes, options: [:]).perform([request])
            guard request.results?.first?.payloadStringValue == path,
              let post = URL(string: "/photo", relativeTo: url)?.absoluteURL
            else { throw BoardError.problem("QR round trip failed") }
            var upload = URLRequest(url: post)
            upload.httpMethod = "POST"
            upload.httpBody = payload
            upload.setValue(url.fragment, forHTTPHeaderField: "X-Boardform")
            let (_, response) = try await URLSession.shared.data(for: upload)
            replyHandler((response as? HTTPURLResponse)?.statusCode == 200, nil)
          case "testPhotoInput":
            guard let jpeg64 = d["image"] as? String, let data = Data(base64Encoded: jpeg64) else {
              throw BoardError.problem("No test photo")
            }
            let file = dataDir.appendingPathComponent(UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: file) }
            try data.write(to: file)
            let picked = try selectedPhoto(file)
            try Data("invalid".utf8).write(to: file)
            let rejected = (try? selectedPhoto(file)) == nil
            let votes = dominantTurn([-1: 9, 0: 3]) == -1 && dominantTurn([1: 6, -1: 4]) == 0
              && dominantTurn([1: 3]) == 0 && dominantTurn([1: 8, 0: 1]) == 1
            replyHandler(!picked.isEmpty && rejected && votes, nil)
          case "testReceive":
            guard let jpeg64 = d["image"] as? String, let data = Data(base64Encoded: jpeg64) else {
              throw BoardError.problem("No test data")
            }
            let pb = NSPasteboard.withUniqueName()
            defer { pb.releaseGlobally() }
            let type = NSPasteboard.PasteboardType(UTType.jpeg.identifier)
            pb.setData(data, forType: type)
            let responder = web.validRequestor(forSendType: nil, returnType: type) as? BoardView
            let installed = NSApp.mainMenu?.item(at: 1)?.submenu?.items.contains {
              $0.identifier == .init(NSMenuItem.importFromDeviceIdentifier.rawValue)
            }
            replyHandler(installed == true && responder === web && web.readSelection(from: pb), nil)
        #endif
        case "agentInfo":
          let path = Bundle.main.executableURL!.path
          let codex = AgentRunner.executable("codex")
          let claude = AgentRunner.executable("claude")
          replyHandler(
            [
              "path": path, "codex": codex != nil, "claude": claude != nil,
              "codexPath": codex?.path ?? "", "claudePath": claude?.path ?? "",
            ] as [String: Any], nil)
        case "copySelection", "hasSelection":
          // Keep all diagram content in this process. Only an opaque token goes on the pasteboard.
          guard UUID(uuidString: id) != nil else { throw BoardError.problem("Invalid selection") }
          if op == "copySelection" {
            selectionBoard.prepareForNewContents(with: .currentHostOnly)
            replyHandler(selectionBoard.setString(id, forType: selectionType), nil)
          } else {
            replyHandler(selectionBoard.string(forType: selectionType) == id, nil)
          }
        case "copyCommand":
          guard let text = d["command"] as? String, text.hasSuffix(" --mcp"), text.count < 5000
          else { throw BoardError.problem("Invalid setup command.") }
          selectionBoard.clearContents()
          replyHandler(selectionBoard.setString(text, forType: .string), nil)
        case "mcp":
          if d["enabled"] as? Bool == true {
            try boardBridge.open(web)
          } else {
            boardBridge.close()
          }
          replyHandler(true, nil)
        case "analyzePhoto", "checkPhoto", "agentEdit":
          guard UUID(uuidString: id) != nil, let provider = d["provider"] as? String,
            ["codex", "claude"].contains(provider)
          else { throw BoardError.problem("Invalid agent request.") }
          var photo: Data?
          let check = op == "checkPhoto"
          if check && provider != "codex" { throw BoardError.problem("Choose Codex for close-ups.") }
          if op != "agentEdit" {
            guard let image = d["data"] as? String, let bytes = Data(base64Encoded: image) else {
              throw BoardError.problem("Invalid photo request.")
            }
            photo = bytes
          }
          let context = d["context"] as? String ?? ""
          guard context.utf8.count <= 700000 else {
            throw BoardError.problem("This board is too large to send. Work in a smaller section.")
          }
          replyHandler(try await reader.run(provider, photo: photo, context: context, id: id, check: check), nil)
        case "stopAnalysis":
          reader.stop(id: id)
          replyHandler(true, nil)
        case "openReference":
          guard let path = d["url"] as? String, let address = URL(string: path),
            ["http", "https"].contains(address.scheme?.lowercased() ?? ""),
            address.host != nil, address.user == nil, address.password == nil
          else {
            throw BoardError.problem("Invalid web reference")
          }
          replyHandler(NSWorkspace.shared.open(address), nil)
        case "sideRead", "sideWrite":
          let key = d["key"] as? String
          guard key == "workspace" || (key == "versions" && UUID(uuidString: id) != nil) else {
            throw BoardError.problem("Invalid document")
          }
          let file = dataDir.appendingPathComponent(
            key == "workspace" ? "workspace.json" : "versions-" + id + ".json")
          if op == "sideRead" {
            replyHandler(try await storage.read(file, fallback: ""), nil)
          } else {
            guard let body = d["json"] as? String else { throw BoardError.problem("Empty record") }
            try await storage.write(body, to: file)
            replyHandler(true, nil)
          }
        case "profiles":
          let url = dataDir.appendingPathComponent("styles.json")
          replyHandler(try await storage.read(url, fallback: "{}"), nil)
        case "saveProfiles":
          guard let json = d["json"] as? String else { throw BoardError.problem("Missing styles") }
          try await storage.write(json, to: dataDir.appendingPathComponent("styles.json"))
          replyHandler(true, nil)
        case "list":
          let entries = try await storage.entries(in: dataDir)
          let rows: [[String: Any]] = entries.map {
            ["id": $0.id, "title": $0.title ?? "Untitled", "modified": $0.modified ?? 0]
          }
          replyHandler(rows, nil)
        case "load":
          replyHandler(try await storage.read(boardFile(id)), nil)
        case "save":
          guard let json = d["json"] as? String else { throw BoardError.problem("Missing data") }
          try await storage.write(json, to: boardFile(id))
          replyHandler(true, nil)
        case "delete":
          let file = try boardFile(id)
          let versions = dataDir.appendingPathComponent("versions-" + id + ".json")
          try await storage.remove(file, versions: versions)
          replyHandler(true, nil)
        case "photo":
          let panel = NSOpenPanel()
          // Downloads and temporary attachments can lack an image type in Finder.
          // Let the user pick a file, then check the actual bytes with Image I/O.
          panel.title = "Choose a whiteboard photo"
          panel.prompt = "Open Photo"
          panel.message = "Choose a JPEG, HEIC, PNG or another supported image."
          guard let url = chooseFile(panel) else {
            replyHandler("", nil)
            return
          }
          let photo = try await Task.detached(priority: .userInitiated) {
            try selectedPhoto(url)
          }.value
          replyHandler("data:image/jpeg;base64," + photo.base64EncodedString(), nil)
        case "photoTurn":
          guard let str = d["data"] as? String, let bytes = Data(base64Encoded: str) else {
            replyHandler(0, nil)
            return
          }
          replyHandler(await Task.detached(priority: .userInitiated) { photoTurn(bytes) }.value, nil)
        case "ocr", "normalize":
          guard let str = d["data"] as? String, let bytes = Data(base64Encoded: str),
            let src = CGImageSourceCreateWithData(bytes as CFData, nil)
          else { throw BoardError.problem("Use a JPEG, HEIC or PNG photo.") }
          let (img, compressed) = try jpeg(src)
          if op == "normalize" {
            replyHandler("data:image/jpeg;base64," + compressed.base64EncodedString(), nil)
            return
          }
          let result = try await Task.detached(priority: .userInitiated) { try readText(img) }.value
          replyHandler(result, nil)
        case "export":
          guard let txt = d["data"] as? String, let bytes = Data(base64Encoded: txt) else {
            throw BoardError.problem("Missing export.")
          }
          replyHandler(try await saveData(bytes, name), nil)
        case "pdf", "print":
          guard let pages = d["pages"] as? [String], let w = d["width"] as? CGFloat,
            let h = d["height"] as? CGFloat, !pages.isEmpty
          else { throw BoardError.problem("Missing pages.") }
          let maker = PDFMaker(w: w, h: h)
          let doc = try await maker.build(pages)
          if op == "print" {
            let info = NSPrintInfo.shared.copy() as! NSPrintInfo
            info.paperSize = NSSize(width: h, height: w)
            info.orientation = .landscape
            info.leftMargin = 0
            info.rightMargin = 0
            info.topMargin = 0
            info.bottomMargin = 0
            if let job = doc.printOperation(
              for: info, scalingMode: .pageScaleToFit, autoRotate: true)
            {
              job.showsPrintPanel = true
              job.showsProgressPanel = true
              replyHandler(job.run(), nil)
            } else {
              throw BoardError.problem("Save a PDF and print it in Preview.")
            }
          } else if let bytes = doc.dataRepresentation() {
            replyHandler(try await saveData(bytes, name), nil)
          } else {
            throw BoardError.problem("PDF export failed.")
          }
        default: throw BoardError.problem("Unsupported command")
        }
      } catch { replyHandler(nil, error.localizedDescription) }
    }
  }
  #if QA
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      Task {
        defer { selectionBoard.releaseGlobally() }
        do {
          let code = try String(
            contentsOf: dataDir.appendingPathComponent("qa.js"), encoding: .utf8)
          let value: Any? = try await webView.callAsyncJavaScript(
            code, arguments: [:], in: nil, contentWorld: .page)
          print(value ?? "No result")
        } catch { print(error as NSError) }
        NSApp.terminate(nil)
      }
    }
  #endif
}
if CommandLine.arguments.dropFirst().first == "--mcp" {
  BoardBridge.serve()
  exit(0)
}
MainActor.assumeIsolated {
  let app = NSApplication.shared
  let delegate = BoardApp()
  app.delegate = delegate
  #if QA
    app.setActivationPolicy(.accessory)
  #else
    app.setActivationPolicy(.regular)
  #endif
  app.run()

}
