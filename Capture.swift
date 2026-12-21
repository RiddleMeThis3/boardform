import AppKit
import ImageIO
import PDFKit
import UniformTypeIdentifiers
import WebKit

// AppKit owns discovery, pairing, consent and transport. It supplies a private
// pasteboard to readSelection; receiving a capture never polls the clipboard.
@MainActor
final class BoardView: WKWebView, @MainActor NSServicesMenuRequestor {
  override func magnify(with event: NSEvent) {
    let point = convert(event.locationInWindow, from: nil)
    let y = isFlipped ? point.y : bounds.height - point.y
    callAsyncJavaScript(
      "pinchZoom(delta, x, y)",
      arguments: ["delta": event.magnification, "x": point.x, "y": y],
      in: nil, in: .page, completionHandler: nil)
  }

  static let cameraTypes = Set(
    NSImage.imageTypes + [
      UTType.image.identifier, UTType.jpeg.identifier, UTType.heic.identifier,
      UTType.pdf.identifier,
    ])
  static func installCapture(in menu: NSMenu, at index: Int) {
    let item = NSMenuItem(title: "Import from iPhone or iPad", action: nil, keyEquivalent: "")
    item.identifier = NSMenuItem.importFromDeviceIdentifier
    menu.insertItem(item, at: index)
  }

  override func validRequestor(
    forSendType sendType: NSPasteboard.PasteboardType?, returnType: NSPasteboard.PasteboardType?
  ) -> Any? {
    if sendType == nil, let type = returnType, Self.cameraTypes.contains(type.rawValue) {
      return self
    }
    return super.validRequestor(forSendType: sendType, returnType: returnType)
  }

  static func photoData(_ pasteboard: NSPasteboard) throws -> (Data, String) {
    let items = pasteboard.types ?? []
    // Try the original encoded image first so EXIF orientation survives.
    let preferred: [NSPasteboard.PasteboardType] = [
      .init(UTType.heic.identifier), .init(UTType.jpeg.identifier), .png, .tiff,
    ]
    for type in preferred + items
    where items.contains(type) && type != .pdf && cameraTypes.contains(type.rawValue) {
      if let bytes = pasteboard.data(forType: type),
        let source = CGImageSourceCreateWithData(bytes as CFData, nil),
        let (_, data) = try? jpeg(source)
      {
        return (data, "")
      }
    }
    // Scan Documents can also appear in the system menu.
    if items.contains(.pdf), let data = pasteboard.data(forType: .pdf),
      let doc = PDFDocument(data: data), let page = doc.page(at: 0)
    {
      let size = page.bounds(for: .cropBox).size
      let scale = 3600 / max(1, max(size.width, size.height))
      let image = page.thumbnail(
        of: NSSize(width: size.width * scale, height: size.height * scale), for: .cropBox)
      if let bytes = image.tiffRepresentation,
        let source = CGImageSourceCreateWithData(bytes as CFData, nil)
      {
        return (
          try jpeg(source).1, doc.pageCount > 1 ? "Only the first scanned page was imported." : ""
        )
      }
    }
    if let bytes = NSImage(pasteboard: pasteboard)?.tiffRepresentation,
      let src = CGImageSourceCreateWithData(bytes as CFData, nil)
    {
      return (try jpeg(src).1, "")
    }
    throw BoardError.problem("No readable image. Choose Take Photo on your iPhone and try again.")
  }

  @objc func readSelection(from pasteboard: NSPasteboard) -> Bool {
    do {
      let (bytes, caption) = try Self.photoData(pasteboard)
      let payload = "data:image/jpeg;base64," + bytes.base64EncodedString()
      callAsyncJavaScript(
        "await ready; await receiveCapture(photo, caption); return true",
        arguments: ["photo": payload, "caption": caption], in: nil, in: .page
      ) { [weak self] result in
        if case .failure = result {
          self?.evaluateJavaScript("toast('Could not open this photo. Please try again.',5000)")
        }
      }
      return true
    } catch {
      callAsyncJavaScript(
        "toast(message,5000)", arguments: ["message": error.localizedDescription], in: nil,
        in: .page, completionHandler: nil)
      return false
    }
  }

  func showDeviceMenu(x: CGFloat, y: CGFloat) {
    guard let window = window else { return }
    window.makeFirstResponder(self)
    let menu = NSMenu(title: "iPhone")
    // An ordinary context menu lets AppKit populate live Continuity actions.
    let code = NSMenuItem(
      title: "Connect with QR Code…", action: #selector(showQR), keyEquivalent: "")
    code.target = self
    menu.addItem(code)
    let help = NSMenuItem(title: "iPhone setup…", action: #selector(showHelp), keyEquivalent: "")
    help.target = self
    menu.addItem(help)
    let point = convert(NSPoint(x: x, y: isFlipped ? y : bounds.height - y), to: nil)
    guard
      let event = NSEvent.mouseEvent(
        with: .rightMouseDown, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: 1, pressure: 1)
    else {
      showHelp()
      return
    }
    NSMenu.popUpContextMenu(menu, with: event, for: self)
  }

  @objc private func showQR() { evaluateJavaScript("offerTransfer()") }
  @objc private func showHelp() { evaluateJavaScript("phoneHelp()") }
}
