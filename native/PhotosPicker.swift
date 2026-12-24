import AppKit
import Photos
import SwiftUI
import ImageIO
import CoreImage

// This helper starts only after the user chooses Photos in JoeNotes.
// Its one stdout message contains selected image bytes, never library paths.
private let maximumSelection = 5
private let maximumBytes = 2 * 1024 * 1024

private func finish(_ value: [String: Any]) -> Never {
    if let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([10]))
    }
    exit(0)
}

private func encodedImage(_ image: NSImage) -> String? {
    var rectangle = NSRect(origin: .zero, size: image.size)
    guard let original = image.cgImage(forProposedRect: &rectangle, context: nil, hints: nil) else { return nil }
    var edge = min(2400.0, Double(max(original.width, original.height)))
    while edge >= 1 {
        let scale = min(1, edge / Double(max(original.width, original.height)))
        let width = max(1, Int(Double(original.width) * scale))
        let height = max(1, Int(Double(original.height) * scale))
        guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        context.setFillColor(NSColor.white.cgColor)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.interpolationQuality = .high
        context.draw(original, in: CGRect(x: 0, y: 0, width: width, height: height))
        guard let resized = context.makeImage() else { return nil }
        let bitmap = NSBitmapImageRep(cgImage: resized)
        for quality in [0.9, 0.78, 0.6, 0.4] {
            if let data = bitmap.representation(using: .jpeg, properties: [.compressionFactor: quality]), data.count <= maximumBytes {
                return "data:image/jpeg;base64," + data.base64EncodedString()
            }
        }
        if edge <= 300 { return nil }
        edge = max(1, edge * 0.7)
    }
    return nil
}

private func preparedImage(_ data: Data, orientation: CGImagePropertyOrientation) -> NSImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
          let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: false,
            kCGImageSourceThumbnailMaxPixelSize: 2400,
            kCGImageSourceShouldCacheImmediately: true
          ] as CFDictionary) else { return nil }
    // PhotoKit provides orientation independently of the encoded image metadata.
    // Downsample first, then apply it exactly once, including mirrored photos.
    let oriented = CIImage(cgImage: thumbnail).oriented(forExifOrientation: Int32(orientation.rawValue))
    let context = CIContext(options: [.cacheIntermediates: false])
    guard let image = context.createCGImage(oriented, from: oriented.extent) else { return nil }
    return NSImage(cgImage: image, size: NSSize(width: image.width, height: image.height))
}

private func fixtureImage(size: NSSize = NSSize(width: 4096, height: 3072)) -> NSImage {
    let image = NSImage(size: size)
    image.lockFocus()
    NSColor.systemPurple.setFill()
    NSRect(origin: .zero, size: size).fill()
    image.unlockFocus()
    return image
}

@MainActor private final class PickerModel: ObservableObject {
    @Published var assets: [PHAsset] = []
    @Published var selected: Set<String> = []
    @Published var authorization: PHAuthorizationStatus = .notDetermined
    @Published var loading = true
    @Published var importing = false
    @Published var error: String?
    @Published var shown = 500
    let fixture: Bool
    let manager = PHCachingImageManager()
    private var fetched: PHFetchResult<PHAsset>?
    @Published var fixtureChecked = false

    init(fixture: Bool) { self.fixture = fixture }

    func start() {
        if fixture { loading = false; authorization = .authorized; return }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            DispatchQueue.main.async {
                self.authorization = status
                self.loading = false
                if status == .authorized || status == .limited { self.fetch() }
            }
        }
    }

    func fetch() {
        let options = PHFetchOptions()
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        fetched = PHAsset.fetchAssets(with: .image, options: options)
        loadVisible()
    }

    func loadVisible() {
        guard let fetched else { return }
        assets = (0..<min(shown, fetched.count)).map { fetched.object(at: $0) }
    }

    var hasMore: Bool { (fetched?.count ?? 0) > assets.count }
    var count: Int { fixture ? (fixtureChecked ? 1 : 0) : selected.count }

    func toggle(_ id: String) {
        var next = selected
        if next.contains(id) { next.remove(id) }
        else if next.count < maximumSelection { next.insert(id) }
        selected = next
    }

    func importSelected() {
        guard count > 0, !importing else { return }
        importing = true
        error = nil
        if fixture {
            guard let src = encodedImage(fixtureImage()) else { importFailed(); return }
            finish(["ok": true, "images": [["src": src, "alt": "Sample photo"]]])
        }
        let chosen = assets.filter { selected.contains($0.localIdentifier) }
        export(chosen, index: 0, images: [])
    }

    private func export(_ chosen: [PHAsset], index: Int, images: [[String: String]]) {
        guard index < chosen.count else { finish(["ok": true, "images": images]) }
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = true
        options.deliveryMode = .highQualityFormat
        options.version = .current
        manager.requestImageDataAndOrientation(for: chosen[index], options: options) { data, _, orientation, info in
            DispatchQueue.main.async {
                guard info?[PHImageErrorKey] == nil, let data, let image = preparedImage(data, orientation: orientation),
                      let src = encodedImage(image) else { self.importFailed(); return }
                let formatter = DateFormatter()
                formatter.dateStyle = .medium
                let alt = chosen[index].creationDate.map { "Photo from " + formatter.string(from: $0) } ?? "Photo"
                self.export(chosen, index: index + 1, images: images + [["src": src, "alt": alt]])
            }
        }
    }

    private func importFailed() {
        importing = false
        error = "A photo could not be downloaded or converted. Check your connection and try again, or choose a different photo."
    }
}

private final class ThumbnailLoader: ObservableObject {
    @Published var image: NSImage?
    var request: PHImageRequestID?
}

private struct Thumbnail: View {
    let asset: PHAsset
    let manager: PHCachingImageManager
    @StateObject private var loader = ThumbnailLoader()
    var body: some View {
        ZStack {
            Color.white.opacity(0.05)
            if let image = loader.image { Image(nsImage: image).resizable().scaledToFill() }
            else { ProgressView().controlSize(.small) }
        }
        .frame(height: 140).frame(maxWidth: .infinity).clipped()
        .onAppear {
            let options = PHImageRequestOptions()
            options.isNetworkAccessAllowed = true
            options.deliveryMode = .opportunistic
            loader.request = manager.requestImage(for: asset, targetSize: CGSize(width: 320, height: 280), contentMode: .aspectFill, options: options) { result, _ in
                DispatchQueue.main.async { loader.image = result }
            }
        }
        .onDisappear { if let request = loader.request { manager.cancelImageRequest(request) } }
    }
}

private struct PickerView: View {
    @ObservedObject var model: PickerModel
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                VStack(alignment: .leading, spacing: 5) {
                    Text("Add photos").font(.title2.weight(.semibold))
                    Text("Choose up to 5 photos to copy into your note.").foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "photo.on.rectangle.angled").font(.title).foregroundStyle(Color.purple)
            }
            Divider()
            if model.loading { Spacer(); HStack { Spacer(); ProgressView("Opening Photos…"); Spacer() }; Spacer() }
            else if model.authorization == .denied || model.authorization == .restricted {
                Spacer()
                VStack(spacing: 14) {
                    Image(systemName: "lock.shield").font(.largeTitle)
                    Text("Photos access is off").font(.headline)
                    Text("Allow JoeNotes Photos in System Settings → Privacy & Security → Photos, then reopen this picker.")
                        .foregroundStyle(.secondary).multilineTextAlignment(.center).frame(maxWidth: 420)
                    Button("Open System Settings") {
                        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Photos") { NSWorkspace.shared.open(url) }
                    }
                }.frame(maxWidth: .infinity)
                Spacer()
            } else {
                if model.authorization == .limited {
                    Text("Showing the photos you allowed. You can change access in System Settings.").font(.caption).foregroundStyle(.secondary)
                }
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                        if model.fixture {
                            Button { model.fixtureChecked.toggle() } label: {
                                Image(nsImage: fixtureImage()).resizable().scaledToFill().frame(height: 140).clipped()
                                    .overlay(alignment: .topTrailing) { selectionMark(model.fixtureChecked) }
                            }.buttonStyle(.plain).accessibilityLabel("Sample photo").accessibilityValue(model.fixtureChecked ? "Selected" : "Not selected")
                        }
                        ForEach(model.assets, id: \.localIdentifier) { asset in
                            Button { model.toggle(asset.localIdentifier) } label: {
                                Thumbnail(asset: asset, manager: model.manager)
                                    .overlay(alignment: .topTrailing) { selectionMark(model.selected.contains(asset.localIdentifier)) }
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(model.selected.contains(asset.localIdentifier) ? Color.purple : Color.clear, lineWidth: 3))
                            }.buttonStyle(.plain).accessibilityLabel("Photo \(model.assets.firstIndex(of: asset).map { $0 + 1 } ?? 0)")
                                .accessibilityValue(model.selected.contains(asset.localIdentifier) ? "Selected" : "Not selected")
                        }
                    }.padding(3)
                    if model.assets.isEmpty && !model.fixture { Text("No photos found in your library.").foregroundStyle(.secondary).padding(40) }
                    if model.hasMore { Button("Load more photos") { model.shown += 500; model.loadVisible() }.padding() }
                }.disabled(model.importing)
            }
            if let error = model.error { Text(error).foregroundStyle(.red).font(.callout) }
            Divider()
            HStack {
                if model.importing { ProgressView().controlSize(.small); Text("Downloading and preparing photos…").foregroundStyle(.secondary) }
                else { Text("\(model.count) selected").foregroundStyle(.secondary) }
                Spacer()
                Button("Cancel") { finish(["ok": true, "canceled": true, "images": []]) }.keyboardShortcut(.cancelAction)
                Button("Add photos") { model.importSelected() }.keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent).tint(.purple).disabled(model.count == 0 || model.importing)
            }
        }.padding(24).frame(minWidth: 640, minHeight: 500).preferredColorScheme(.dark)
            .onAppear { model.start() }
    }

    private func selectionMark(_ selected: Bool) -> some View {
        Image(systemName: selected ? "checkmark.circle.fill" : "circle")
            .font(.title2).foregroundStyle(selected ? Color.purple : Color.white)
            .background(Circle().fill(Color.black.opacity(0.5))).padding(8)
    }
}

private final class PickerDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow?
    func applicationDidFinishLaunching(_ notification: Notification) {
        if CommandLine.arguments.contains("--self-test") {
            let testSizes = [NSSize(width: 1, height: 1), NSSize(width: 600, height: 1600), NSSize(width: 4096, height: 3072)]
            for size in testSizes {
                guard let encoded = encodedImage(fixtureImage(size: size)),
                      let data = Data(base64Encoded: String(encoded.dropFirst("data:image/jpeg;base64,".count))),
                      data.count <= maximumBytes, let decoded = NSImage(data: data), decoded.isValid else {
                    finish(["ok": false, "error": "Image conversion self-test failed."])
                }
            }
            guard let data = fixtureImage(size: NSSize(width: 400, height: 200)).tiffRepresentation,
                  let rotated = preparedImage(data, orientation: .right), rotated.size.height > rotated.size.width,
                  let mirrored = preparedImage(data, orientation: .leftMirrored), mirrored.size.height > mirrored.size.width else {
                finish(["ok": false, "error": "Photo orientation self-test failed."])
            }
            guard let src = encodedImage(fixtureImage()) else { finish(["ok": false, "error": "Image conversion failed."]) }
            finish(["ok": true, "images": [["src": src, "alt": "Sample photo"]]])
        }
        let model = PickerModel(fixture: CommandLine.arguments.contains("--test-fixture"))
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 790, height: 650),
                              styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "JoeNotes Photos"
        window.minSize = NSSize(width: 640, height: 500)
        window.appearance = NSAppearance(named: .darkAqua)
        window.contentView = NSHostingView(rootView: PickerView(model: model))
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        self.window = window
        NSApp.activate(ignoringOtherApps: true)
    }
    func windowWillClose(_ notification: Notification) { finish(["ok": true, "canceled": true, "images": []]) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

let application = NSApplication.shared
private let delegate = PickerDelegate()
application.delegate = delegate
application.setActivationPolicy(.regular)
application.run()
