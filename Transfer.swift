import AppKit
import CoreImage
import ImageIO
import Network

// A single opt-in photo transfer. The phone can only fetch the bundled picker
// and submit one image. There are no library, filesystem, or proxy endpoints.
@MainActor
final class PhotoTransfer {
  private let token = UUID().uuidString.lowercased()
  private let address: String
  private var listener: NWListener?
  private var peers = [ObjectIdentifier: PhoneRequest]()
  private var started: ((Result<[String: String], Error>) -> Void)?
  private var expires: DispatchWorkItem?
  private var deadline: Date = .distantPast
  private var host = ""
  private var active = false
  private let picker: Data
  var onPhoto: ((String) -> Void)?
  var onEnd: ((String) -> Void)?
  static let limit = 40 * 1024 * 1024

  static func localAddress() -> String? {
    #if QA
      return "127.0.0.1"
    #else
      var list: UnsafeMutablePointer<ifaddrs>?
      guard getifaddrs(&list) == 0, let first = list else { return nil }
      defer { freeifaddrs(first) }
      var addresses = [(String, String)]()
      for p in sequence(first: first, next: { $0.pointee.ifa_next }) {
        let i = p.pointee
        let name = String(cString: i.ifa_name)
        guard name.hasPrefix("en"), let a = i.ifa_addr, Int32(a.pointee.sa_family) == AF_INET,
          (i.ifa_flags & UInt32(IFF_UP | IFF_RUNNING)) == UInt32(IFF_UP | IFF_RUNNING)
        else { continue }
        var buf = [CChar](repeating: 0, count: Int(NI_MAXHOST))
        guard
          getnameinfo(
            a, socklen_t(a.pointee.sa_len), &buf, socklen_t(buf.count), nil, 0, NI_NUMERICHOST) == 0
        else { continue }
        let ip = String(cString: buf)
        let octets = ip.split(separator: ".").compactMap { Int($0) }
        guard octets.count == 4 else { continue }
        if octets[0] == 10 || (octets[0] == 192 && octets[1] == 168)
          || (octets[0] == 172 && (16...31).contains(octets[1]))
        {
          addresses.append((name, ip))
        }
      }
      return addresses.sorted { $0.0 < $1.0 }.first?.1
    #endif
  }

  init() throws {
    guard let ip = Self.localAddress() else {
      throw BoardError.problem("Join a private Wi-Fi network or use Continuity Camera.")
    }
    address = ip
    guard
      let file = Bundle.main.url(forResource: "phone", withExtension: "html", subdirectory: "ui")
    else { throw BoardError.problem("Phone page is missing.") }
    picker = try Data(contentsOf: file)
  }

  func start() async throws -> [String: String] {
    let params = NWParameters.tcp
    params.requiredLocalEndpoint = .hostPort(host: NWEndpoint.Host(address), port: .any)
    params.acceptLocalOnly = true
    let server = try NWListener(using: params)
    listener = server
    server.stateUpdateHandler = { [weak self] state in
      Task { @MainActor [weak self] in
        guard let self = self, self.listener != nil else { return }
        switch state {
        case .ready: self.becameReady()
        case .failed(_):
          self.stop("Could not receive photos. Check Local Network access for Boardform.")
        default: break
        }
      }
    }
    server.newConnectionHandler = { [weak self] conn in
      Task { @MainActor [weak self] in
        guard let self = self, self.active, self.peers.count < 8 else {
          conn.cancel()
          return
        }
        let req = PhoneRequest(conn, owner: self)
        self.peers[ObjectIdentifier(req)] = req
        req.begin()
      }
    }
    return try await withCheckedThrowingContinuation { continuation in
      started = { continuation.resume(with: $0) }
      server.start(queue: .main)
      DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
        if self?.started != nil {
          self?.stop("The local connection timed out. Check Wi-Fi and local network access.")
        }
      }
    }
  }
  private func becameReady() {
    guard let resolve = started, let port = listener?.port else { return }
    host = address + ":" + String(port.rawValue)
    let url = "http://" + host + "/#" + token
    guard
      let filter = CIFilter(
        name: "CIQRCodeGenerator",
        parameters: ["inputMessage": Data(url.utf8), "inputCorrectionLevel": "M"]),
      let output = filter.outputImage
    else {
      stop("Cannot create this QR code.")
      return
    }
    let scaled = output.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
    guard
      let image = CIContext(options: [.useSoftwareRenderer: true]).createCGImage(
        scaled, from: scaled.extent),
      let bytes = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
    else {
      stop("Cannot draw this QR code.")
      return
    }
    active = true
    deadline = Date().addingTimeInterval(180)
    let expire = DispatchWorkItem { [weak self] in
      self?.stop("This code expired. Generate a new one to try again.")
    }
    expires = expire
    DispatchQueue.main.asyncAfter(deadline: .now() + 180, execute: expire)
    started = nil
    var info = ["qr": "data:image/png;base64," + bytes.base64EncodedString()]
    #if QA
      info["testURL"] = url
    #endif
    resolve(.success(info))
  }
  func stop(_ reason: String = "") {
    let notify = active && !reason.isEmpty
    active = false
    expires?.cancel()
    expires = nil
    listener?.cancel()
    listener = nil
    for peer in peers.values { peer.connection.cancel() }
    peers.removeAll()
    let reply = started
    started = nil
    reply?(.failure(BoardError.problem(reason.isEmpty ? "Transfer canceled." : reason)))
    if notify { onEnd?(reason) }
    onPhoto = nil
    onEnd = nil
  }
  func forget(_ peer: PhoneRequest) { peers.removeValue(forKey: ObjectIdentifier(peer)) }
  func headers(_ peer: PhoneRequest, lines: [String], fields: [String: String]) -> Int? {
    guard active, Date() < deadline, fields["host"] == host else {
      peer.finish(403)
      return nil
    }
    if lines.first == "GET / HTTP/1.1" {
      peer.finish(200, picker, html: true)
      return nil
    }
    guard lines.first == "POST /photo HTTP/1.1" else {
      peer.finish(404)
      return nil
    }
    guard fields["x-boardform"] == token,
      fields["origin"] == nil || fields["origin"] == "http://" + host
    else {
      peer.finish(403)
      return nil
    }
    guard fields["transfer-encoding"] == nil, let count = Int(fields["content-length"] ?? ""),
      count > 0, count <= Self.limit
    else {
      peer.finish(413)
      return nil
    }
    guard !peers.values.contains(where: { $0.receiving }) else {
      peer.finish(409)
      return nil
    }
    return count
  }
  func receive(_ peer: PhoneRequest, bytes: Data) {
    guard active, Date() < deadline else {
      peer.finish(403)
      return
    }
    guard let source = CGImageSourceCreateWithData(bytes as CFData, nil),
      let type = CGImageSourceGetType(source) as? String,
      ["public.jpeg", "public.heic", "public.heif", "public.png", "org.webmproject.webp"].contains(
        type),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let w = props[kCGImagePropertyPixelWidth] as? Int,
      let h = props[kCGImagePropertyPixelHeight] as? Int,
      w > 0, h > 0, w <= 30000, h <= 30000, w * h <= 100_000_000,
      let (_, data) = try? jpeg(source)
    else {
      peer.finish(415)
      return
    }
    let deliver = onPhoto
    forget(peer)
    stop()
    peer.finish(200, Data("Received".utf8))
    deliver?("data:image/jpeg;base64," + data.base64EncodedString())
  }
}

// A single HTTP/1.1 request per connection, with fixed-size headers and one
// bounded image body. Reject uploads before buffering if the code is invalid.
@MainActor
final class PhoneRequest {
  let connection: NWConnection
  weak var owner: PhotoTransfer?
  var receiving: Bool { expected != nil && !done }
  private var data = Data()
  private var expected: Int?
  private var done = false
  init(_ conn: NWConnection, owner: PhotoTransfer) {
    connection = conn
    self.owner = owner
  }
  func begin() {
    connection.start(queue: .main)
    DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in self?.finish(408) }
    read()
  }
  private func read() {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 128 * 1024) {
      [weak self] chunk, _, last, error in
      Task { @MainActor [weak self] in self?.accept(chunk, last: last || error != nil) }
    }
  }
  private func accept(_ chunk: Data?, last: Bool) {
    guard !done, let owner = owner else { return }
    if let chunk = chunk { data.append(chunk) }
    if expected == nil {
      if let r = data.range(of: Data("\r\n\r\n".utf8)) {
        guard r.lowerBound <= 16384,
          let header = String(data: data[..<r.lowerBound], encoding: .utf8)
        else {
          finish(400)
          return
        }
        let lines = header.components(separatedBy: "\r\n")
        var fields = [String: String]()
        for line in lines.dropFirst() {
          let pair = line.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
          guard pair.count == 2, fields[pair[0].lowercased()] == nil else {
            finish(400)
            return
          }
          fields[pair[0].lowercased()] = pair[1].trimmingCharacters(in: .whitespaces)
        }
        guard let count = owner.headers(self, lines: lines, fields: fields) else { return }
        expected = count
        data = Data(data[r.upperBound...])
        if fields["expect"]?.lowercased() == "100-continue" {
          connection.send(
            content: Data("HTTP/1.1 100 Continue\r\n\r\n".utf8), completion: .idempotent)
        }
      } else if data.count > 16384 {
        finish(400)
        return
      }
    }
    if let n = expected, data.count >= n {
      guard data.count == n else {
        finish(400)
        return
      }
      owner.receive(self, bytes: data)
      return
    }
    if last { finish(400) } else { read() }
  }
  func finish(_ status: Int, _ bytes: Data = Data(), html: Bool = false) {
    guard !done else { return }
    done = true
    owner?.forget(self)
    let mime = html ? "text/html; charset=utf-8" : "text/plain"
    let message = "HTTP/1.1 " + String(status) + (status == 200 ? " OK" : " Error")
    let header = [
      message, "Content-Type: " + mime, "Content-Length: " + String(bytes.count),
      "Cache-Control: no-store", "Connection: close", "X-Frame-Options: DENY",
      "Referrer-Policy: no-referrer", "X-Content-Type-Options: nosniff",
      "Content-Security-Policy: default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "", "",
    ].joined(separator: "\r\n")
    let conn = connection
    conn.send(
      content: Data(header.utf8) + bytes, completion: .contentProcessed { _ in conn.cancel() })
  }
}
