// Support code emitted with the native output (docs/api.md 4.4; notes/T013-p3-review-p4-plan.md section 2 items 2 and 3): the
// checked conversions, the Dragon views (box, clip and the text view that places every glyph itself), the tree that applies the translated
// engine's snapped frames at the device scale, the measurer bridge (shaped over a host HarfBuzz, else font data) with its Ahem
// self-check, and the dump reader. It is emitted source, never a hand-written file and never a runtime package. Line boxes, baselines, border widths and the text
// instance size come from the translated engine; nothing is recomputed from UIFont or FontMetrics.
import { sha256Hex } from '../digest.ts';
import type { GeneratedFile } from '../types.ts';
import type { FontSpec, VariantNumeric } from '@dragon/layout';
import type { NativeBackend, NativeProgram } from '../lower/native-program.ts';
import type { PaintPlantName } from './paint/registry.ts';
import type { MediaPlantName } from './runtime/media.ts';
import { mediaPlants } from './runtime/media.ts';
import { nativePaints, PAINT_STAGES, paintPlants, soleHook, stagePainters } from './paint/registry.ts';
import { runtimeSupportFiles } from './runtime/index.ts';

export const NATIVE_SUPPORT_VERSION = 'dragon.native-support/1';

/** One case as the emitters see it: the program, its identity and the expected-dump digests per device DPR. */
export type EmitCase = {
  readonly id: string;
  readonly fixture: string;
  readonly direction: 'ltr' | 'rtl';
  readonly compilerDigest: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly program: NativeProgram;
  readonly expectedDigests: readonly { readonly dpr: number; readonly sha256: string }[];
};

// ---------------------------------------------------------------- Swift (UIKit)

const SWIFT_CHECKED = String.raw`import Foundation

/// The checked conversion from an engine Double to an Int32-range Int: traps on a non-finite, non-integral or out-of-range value.
public func dragonCheckedInt(_ v: Double, _ what: String) -> Int {
  if !v.isFinite || v.rounded(.towardZero) != v || v < -2147483648.0 || v > 2147483647.0 {
    fatalError("dragonCheckedInt: \(what) = \(v) is not an Int32 integer")
  }
  return Int(v)
}

/// A live position in device px that the view tree must hold exactly, because it was set from snapped ints; traps otherwise.
public func dragonWholeDevicePx(_ v: Double, _ what: String) -> Double {
  let r = v.rounded()
  if !(abs(v - r) <= 1e-6) { fatalError("dragonWholeDevicePx: \(what) = \(v) device px is not whole") }
  return r
}

/// Round half up to whole device px (Blink LayoutUnit::Round), for a live text extent the native text engine measured.
public func dragonHalfUp(_ v: Double) -> Double { (v + 0.5).rounded(.down) }
`;

const SWIFT_FONT_TABLES = String.raw`import Foundation

/// Big-endian reads of the sfnt tables the bridge supplies (head, hhea).
public func dragonU16(_ b: [UInt8], _ o: Int) -> Double {
  if o + 2 > b.count { fatalError("dragon font table: read past the end at \(o)") }
  return Double(Int(b[o]) << 8 | Int(b[o + 1]))
}
public func dragonI16(_ b: [UInt8], _ o: Int) -> Double {
  let u = dragonU16(b, o)
  return u >= 32768 ? u - 65536 : u
}

/// unitsPerEm (head 18), ascender (hhea 4), descender (hhea 6, as a positive descent) and lineGap (hhea 8), in font units.
public func dragonFontHeader(head: [UInt8], hhea: [UInt8]) -> (unitsPerEm: Double, ascent: Double, descent: Double, lineGap: Double) {
  return (dragonU16(head, 18), dragonI16(hhea, 4), -dragonI16(hhea, 6), dragonI16(hhea, 8))
}

public func dragonU32(_ b: [UInt8], _ o: Int) -> Int {
  return Int(dragonU16(b, o)) << 16 | Int(dragonU16(b, o + 2))
}

/// The glyph id of a code point from the cmap table (format 12, else format 4); 0 when it is not mapped.
public func dragonGlyph(cmap: [UInt8], _ cp: Int) -> Int {
  let n = Int(dragonU16(cmap, 2))
  var f4 = -1
  var f12 = -1
  for i in 0..<n {
    let platform = Int(dragonU16(cmap, 4 + 8 * i))
    let encoding = Int(dragonU16(cmap, 6 + 8 * i))
    let off = dragonU32(cmap, 8 + 8 * i)
    let format = Int(dragonU16(cmap, off))
    if format == 12 && (platform == 0 || (platform == 3 && encoding == 10)) { f12 = off }
    if format == 4 && (platform == 0 || (platform == 3 && encoding == 1)) && f4 < 0 { f4 = off }
  }
  if f12 >= 0 {
    let groups = dragonU32(cmap, f12 + 12)
    for g in 0..<groups {
      let at = f12 + 16 + 12 * g
      let start = dragonU32(cmap, at)
      let end = dragonU32(cmap, at + 4)
      if cp >= start && cp <= end { return dragonU32(cmap, at + 8) + cp - start }
    }
    return 0
  }
  if f4 < 0 || cp > 0xffff { return 0 }
  let segX2 = Int(dragonU16(cmap, f4 + 6))
  for k in 0..<(segX2 / 2) {
    let end = Int(dragonU16(cmap, f4 + 14 + 2 * k))
    let start = Int(dragonU16(cmap, f4 + 16 + segX2 + 2 * k))
    if cp < start || cp > end { continue }
    let delta = Int(dragonU16(cmap, f4 + 16 + 2 * segX2 + 2 * k))
    let rangeAt = f4 + 16 + 3 * segX2 + 2 * k
    let range = Int(dragonU16(cmap, rangeAt))
    if range == 0 { return (cp + delta) & 0xffff }
    let g = Int(dragonU16(cmap, rangeAt + range + 2 * (cp - start)))
    return g == 0 ? 0 : (g + delta) & 0xffff
  }
  return 0
}

/// A glyph's advance in font units from hmtx (numberOfHMetrics is hhea 34; later glyphs repeat the last advance).
public func dragonAdvance(hhea: [UInt8], hmtx: [UInt8], _ gid: Int) -> Double {
  let n = Int(dragonU16(hhea, 34))
  return dragonU16(hmtx, 4 * min(gid, n - 1))
}

/// The metrics font-relative units read, in font units (T005's rule): glyph x's glyf yMax (loca format from head 50), OS/2
/// sCapHeight (OS/2 88, version 2 or later) and the hmtx advance of glyph 0; 0 where the font has none.
public func dragonMetricUnits(head: [UInt8], hhea: [UInt8], hmtx: [UInt8], cmap: [UInt8], os2: [UInt8], loca: [UInt8], glyf: [UInt8]) -> (xHeight: Double, capHeight: Double, zeroAdvance: Double) {
  let x = dragonGlyph(cmap: cmap, 0x78)
  let long = dragonI16(head, 50) != 0
  let at = long ? dragonU32(loca, 4 * x) : Int(dragonU16(loca, 2 * x)) * 2
  let next = long ? dragonU32(loca, 4 * x + 4) : Int(dragonU16(loca, 2 * x + 2)) * 2
  let xHeight = x == 0 || next == at ? 0 : dragonI16(glyf, at + 8)
  let capHeight = dragonU16(os2, 0) >= 2 ? dragonI16(os2, 88) : 0
  let zero = dragonGlyph(cmap: cmap, 0x30)
  return (xHeight, capHeight, zero == 0 ? 0 : dragonAdvance(hhea: hhea, hmtx: hmtx, zero))
}

/// The raw data as the translated measurer's FontData.
public func dragonFontData(unitsPerEm: Double, ascent: Double, descent: Double, lineGap: Double, advances: [Double], xHeight: Double, capHeight: Double, zeroAdvance: Double, ellipsisAdvance: Double) -> FontData {
  return FontData(unitsPerEm, ascent, descent, lineGap, JsArray(advances), xHeight, capHeight, zeroAdvance, ellipsisAdvance)
}

/// The bridge self-check: the raw data read from the bundled font equal the Ahem constants of the translated engine.
public func dragonSelfCheck(_ d: FontData) -> [String] {
  let want = text_AHEM_FONT_DATA
  var out: [String] = []
  if d.unitsPerEm != want.unitsPerEm { out.append("unitsPerEm \(d.unitsPerEm), Ahem \(want.unitsPerEm)") }
  if d.ascent != want.ascent { out.append("ascent \(d.ascent), Ahem \(want.ascent)") }
  if d.descent != want.descent { out.append("descent \(d.descent), Ahem \(want.descent)") }
  if d.lineGap != want.lineGap { out.append("lineGap \(d.lineGap), Ahem \(want.lineGap)") }
  if d.xHeight != want.xHeight { out.append("xHeight \(d.xHeight), Ahem \(want.xHeight)") }
  if d.capHeight != want.capHeight { out.append("capHeight \(d.capHeight), Ahem \(want.capHeight)") }
  if d.zeroAdvance != want.zeroAdvance { out.append("zeroAdvance \(d.zeroAdvance), Ahem \(want.zeroAdvance)") }
  if d.ellipsisAdvance != want.ellipsisAdvance { out.append("ellipsisAdvance \(d.ellipsisAdvance), Ahem \(want.ellipsisAdvance)") }
  let cps = try! text_coveredCodePoints().items
  if d.advances.items.count != want.advances.items.count { out.append("\(d.advances.items.count) advances, Ahem \(want.advances.items.count)") }
  for (k, cp) in cps.enumerated() where k < d.advances.items.count && k < want.advances.items.count {
    if d.advances.items[k] != want.advances.items[k] { out.append("U+\(String(Int(cp), radix: 16, uppercase: true)) advance \(d.advances.items[k]), Ahem \(want.advances.items[k])") }
  }
  return out
}
`;

const swiftViews = (): string => String.raw`import UIKit

public struct DragonRGBA8: Equatable {
  public let r: Int, g: Int, b: Int, a: Int
  public init(_ r: Int, _ g: Int, _ b: Int, _ a: Int) { self.r = r; self.g = g; self.b = b; self.a = a }
}

/// An sRGB UIColor from RGBA8 channels.
public func dragonUIColor(_ c: DragonRGBA8) -> UIColor {
  return UIColor(red: CGFloat(c.r) / 255, green: CGFloat(c.g) / 255, blue: CGFloat(c.b) / 255, alpha: CGFloat(c.a) / 255)
}

/// RGBA8 channels read back from a live colour; nil (no colour) reads as transparent.
public func dragonColorJson(_ color: UIColor?) -> DumpJson {
  guard let color = color else { return .array([.number(0), .number(0), .number(0), .number(0)]) }
  var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
  if !color.getRed(&r, green: &g, blue: &b, alpha: &a) { fatalError("dragon: a colour that does not convert to sRGB") }
  return .array([r, g, b, a].map { DumpJson.number(Double(($0 * 255).rounded())) })
}

public func dragonRGBAJson(_ c: DragonRGBA8) -> DumpJson {
  return .array([.number(Double(c.r)), .number(Double(c.g)), .number(Double(c.b)), .number(Double(c.a))])
}

/// A laid-out node's view: its compiler id, kind and parent, and its applied values read back from the live object.
public protocol DragonNodeView: UIView {
  var dragonId: String { get }
  var dragonKind: String { get }
  var dragonParent: String? { get }
  func dragonApplied() -> DumpJsonObject
}

/// The initial containing block: the fixture root at the device origin, white like Chrome's canvas.
public final class DragonRootView: UIView {
  public init() {
    super.init(frame: .zero)
    backgroundColor = .white
    clipsToBounds = false
  }
  required init?(coder: NSCoder) { fatalError("DragonRootView is built in code") }
}

/// css-overflow-3 §3: the padding box of an overflow: hidden node; its children are clipped to its bounds.
public final class DragonClipView: UIView {
  public init() {
    super.init(frame: .zero)
    clipsToBounds = true
    backgroundColor = nil
    isOpaque = false
  }
  required init?(coder: NSCoder) { fatalError("DragonClipView is built in code") }
}

/// The box geometry every paint stage and after-layout hook receives: the snapped border-box edges (left, top, right, bottom) and
/// the border widths (top, right, bottom, left) in device px, the eight corner radii in device px (horizontal then vertical,
/// top-left first), zero until the radius module fills them (PNT1), and the layout border-box size (width, height) in device px
/// before snapping, which percentage radii resolve against. lu is the unsnapped absolute border box (x, y, width, height) and padding
/// the padding widths (top, right, bottom, left), both in LU at the device scale, which Blink's background geometry reads (BG2).
/// rootX is where the root scroller's scrolling contents start on the x axis, in page LU (0, or negative at Chrome's scroll
/// origin in a right-to-left document overflowing to the left), which starts the cc tiles of the root layer (BG2 R4).
public struct DragonBoxShape {
  public var edges: [Double]
  public var borders: [Double]
  public var radii: [Double]
  public var size: [Double]
  public var lu: [Double]
  public var padding: [Double]
  public var rootX: Double
  /// The viewport in device px (width, height), which a fixed box's own layer origin reads (paint-gradient.ts compositedLayerOrigin).
  public var viewport: [Double]
  public init(edges: [Double], borders: [Double], radii: [Double] = [0, 0, 0, 0, 0, 0, 0, 0], size: [Double] = [0, 0], lu: [Double] = [0, 0, 0, 0], padding: [Double] = [0, 0, 0, 0], rootX: Double = 0, viewport: [Double] = [0, 0]) {
    self.edges = edges; self.borders = borders; self.radii = radii; self.size = size; self.lu = lu; self.padding = padding; self.rootX = rootX; self.viewport = viewport
  }
}

/// A box: backgroundColor is a native property; every other paint is a paint module's (Support/Paint), drawn in CSS stage order.
public final class DragonBoxView: UIView, DragonNodeView {
  public let dragonId: String
  public let dragonKind: String
  public let dragonParent: String?
  /// The shape of the last layout, passed to every paint stage.
  public var dragonShape = DragonBoxShape(edges: [0, 0, 0, 0], borders: [0, 0, 0, 0])
  /// REPL-a: a replaced box's content box, destination rect and drawn part in device px relative to the box ([x, y, width,
  /// height]), from the translated engine after layout (paint.ts replacedPaint); nil for a box that is not replaced.
  public var dragonReplacedContent: [Double]? = nil
  public var dragonReplacedDest: [Double]? = nil
  public var dragonReplacedDrawn: [Double]? = nil
  /// Whether the box paints its own decorations (visibility, T150a); set only by dragonVisibility. The view itself is never hidden.
  public var dragonVisible = true
  /// The text views whose runs this element's visibility governs (its own and its anonymous boxes'), from DragonTree.textNode.
  public var dragonTextLeaves: [DragonTextView] = []
${boxMembers('uikit')}  public init(dragonId: String, kind: String, parent: String?) {
    self.dragonId = dragonId
    self.dragonKind = kind
    self.dragonParent = parent
    super.init(frame: .zero)
    isOpaque = false
    clipsToBounds = false
    contentMode = .redraw
  }
  required init?(coder: NSCoder) { fatalError("DragonBoxView is built in code") }
  public var dragonContainer: UIView { return dragonClipView ?? self }
  public override func draw(_ rect: CGRect) {
    guard let ctx = UIGraphicsGetCurrentContext() else { return }
    dragonPaintBox(self, ctx, dragonShape)
  }
  /// PNT1-opacity-b: any layout or paint change of a box marks every group overlay's composite stale (the effects module).
  public override func setNeedsDisplay() {
    super.setNeedsDisplay()
    dragonGroupsChanged()
  }
  /// The device scale the frames were applied at; clip values are read back in whole device px / scale.
  public var dragonScale: Double = 1
  public func dragonApplied() -> DumpJsonObject {
    return dragonPaintApplied(self)
  }
}

/// One engine line of a text node, as Dragon places it: the line text and its glyph ids, each glyph's origin in device px from the
/// view's left (the engine's advances), the run's left and width in LU (1/64 device px) from the view's left, the line box top and
/// the baseline in device px from the view's top, and the line's UTF-16 offsets in the node's text. A truncated line (TXT2-f) also
/// carries its ellipsis glyphs and their origins, drawn in the ellipsis font's face at its instance size in device px (0 when it has none).
public struct DragonLineSpec {
  public let text: String
  public let glyphs: [CGGlyph]
  public let xs: [Double]
  public let xLU: Double
  public let widthLU: Double
  public let top: Double
  public let baseline: Double
  public let start: Int
  public let end: Int
  public let ellipsisGlyphs: [CGGlyph]
  public let ellipsisXs: [Double]
  public let ellipsisSize: Double
  /// The face id the ellipsis is drawn in (its line's font, truncate.ts), "" when the line has none.
  public let ellipsisFace: String
  /// Small caps (font-variant-caps): each glyph's instance size in device px, 0 for the view's font; empty when every glyph is in it.
  public let sizes: [Double]
}

/// Device px added to every glyph x; 0 except in the glyph-offset-1 raster plant build (P5), which proves the pixel lane sees ink.
public let dragonGlyphPlantDevicePx: Double = 0
/// Device px added to every glyph baseline (down); 0 except in the glyph-offset-y-1 raster plant build (T093).
public let dragonGlyphPlantYDevicePx: Double = 0
/// 1 in the single-run-baseline plant build (INL1a): every line of a text view takes its first line's baseline offset.
public let dragonSingleRunBaselinePlant: Double = 0

/// The layer a text view's glyphs are drawn in. A UIView's own backing store holds only its bounds, so ink outside the node
/// frame (a rounded ascent, overflowing text) would be lost; this layer's frame is the bounds grown to the lines' ink.
public final class DragonGlyphLayer: CALayer {
  weak var owner: DragonTextView?
  public override init() {
    super.init()
    needsDisplayOnBoundsChange = true
    actions = ["bounds": NSNull(), "position": NSNull(), "frame": NSNull(), "contents": NSNull()]
  }
  public override init(layer: Any) { super.init(layer: layer) }
  /// PNT1-opacity-d: a group's backdrop capture draws text painted before it, so a text redraw marks every overlay stale.
  public override func setNeedsDisplay() {
    super.setNeedsDisplay()
    dragonGroupsChanged()
  }
  required init?(coder: NSCoder) { fatalError("DragonGlyphLayer is built in code") }
  public override func draw(in ctx: CGContext) {
    ctx.translateBy(x: -frame.minX, y: -frame.minY)
    owner?.dragonDrawGlyphs(in: ctx)
  }
}

/// A text node: Dragon owns the line breaks and places every glyph at the engine's advances (PM ruling, option ii); Core Text
/// only rasterises (CTFontDrawGlyphs). The text is exposed to accessibility one line at a time (P6b): an element per line, named as
/// Chrome's InlineTextBox and framed on its fragment.
public final class DragonTextView: UIView, DragonNodeView {
  public let dragonId: String
  public let dragonKind: String
  public let dragonParent: String?
  public private(set) var dragonText = ""
  public private(set) var dragonFamily = ""
  public private(set) var dragonColor = DragonRGBA8(0, 0, 0, 255)
  public private(set) var dragonTextColor: UIColor? = nil
  public private(set) var dragonFont: UIFont? = nil
  /// TXT-W: Skia's fake-bold (size, scale) keys and values when Chrome draws this text in synthetic bold, else nil.
  public private(set) var dragonSyntheticBold: (keys: [Double], values: [Double])? = nil
  /// TXT-W: the synthetic oblique's shear (x per unit of height above the baseline), 0 for upright glyphs; Chrome's is Skia's skewX(-1/4).
  public private(set) var dragonGlyphShear: Double = 0
  /// TXT-FX: the -webkit-text-stroke width (css px, points here) and opaque colour each line's outlines are stroked in after the fill, else nil.
  public private(set) var dragonTextStroke: (width: Double, color: DragonRGBA8)? = nil
  /// TXT-FX: the stroke width in device px the layer draws at its scale (Chrome's width * device pixel ratio), which the dump reads.
  var dragonStrokeDeviceWidth: Double { return (dragonTextStroke?.width ?? 0) * scale }
  /// The face id dragonFont is (the bridge's Ahem or a bundled real face, DragonBridge.font(face:pointSize:)).
  public private(set) var dragonFace = ""
  public private(set) var specs: [DragonLineSpec] = []
  private var scale: Double = 1
  private let glyphLayer = DragonGlyphLayer()
  public init(dragonId: String, kind: String, parent: String?) {
    self.dragonId = dragonId
    self.dragonKind = kind
    self.dragonParent = parent
    super.init(frame: .zero)
    isOpaque = false
    backgroundColor = nil
    clipsToBounds = false
    isAccessibilityElement = false
    glyphLayer.owner = self
    glyphLayer.isOpaque = false
    layer.addSublayer(glyphLayer)
  }
  required init?(coder: NSCoder) { fatalError("DragonTextView is built in code") }

  /// The text run from the program: text, font family and colour; the size comes from the engine at the device scale.
  public func dragonSetText(_ text: String, family: String, color: DragonRGBA8) {
    dragonText = text
    dragonFamily = family
    dragonColor = color
    dragonTextColor = dragonUIColor(color)
  }

  /// P6b: the accessibility elements, one per line in order, from dragonSetAccessibleLines.
  public private(set) var dragonAccessibleLines: [UIAccessibilityElement] = []

  /// P6b: each line's name (its code points, with the collapsible space it hangs at the line's end, as Chrome's InlineTextBox names
  /// it) and frame (its fragment, in device px from the view's top-left) as a static text element in the view's space.
  public func dragonSetAccessibleLines(names: [String], rects: [[Double]], scale: Double) {
    let s = CGFloat(scale)
    dragonAccessibleLines = zip(names, rects).map { name, r in
      let e = UIAccessibilityElement(accessibilityContainer: self)
      e.accessibilityLabel = name
      e.accessibilityTraits = .staticText
      e.accessibilityFrameInContainerSpace = CGRect(x: CGFloat(r[0]) / s, y: CGFloat(r[1]) / s, width: CGFloat(r[2]) / s, height: CGFloat(r[3]) / s)
      return e
    }
    isAccessibilityElement = false
    accessibilityLabel = nil
    accessibilityElements = dragonAccessibleLines
  }

  /// P6b: the view as one static text element named with its text, for a leaf text-overflow truncates (for now): Chrome's
  /// InlineTextBoxes there are its hidden full run, its painted part and the ellipsis, not lines, and its StaticText is the text.
  public func dragonSetAccessibleWhole(_ text: String) {
    dragonAccessibleLines = []
    accessibilityElements = nil
    isAccessibilityElement = true
    accessibilityTraits = .staticText
    accessibilityLabel = text
  }

  /// The synthetic oblique from the program: every glyph is sheared about its baseline origin; advances are the upright face's.
  public func dragonSetGlyphShear(_ shear: Double) {
    dragonGlyphShear = shear
    setNeedsLayout()
    glyphLayer.setNeedsDisplay()
  }

  /// The synthetic bold from the program: every glyph outline is stroked and filled; advances are the face's.
  public func dragonSetSyntheticBold(keys: [Double], values: [Double]) {
    dragonSyntheticBold = (keys, values)
    setNeedsLayout()
    glyphLayer.setNeedsDisplay()
  }

  /// The text stroke from the program: after each line's fill, its glyph outlines are stroked with a miter join (limit 4).
  public func dragonSetTextStroke(width: Double, color: DragonRGBA8) {
    dragonTextStroke = (width, color)
    setNeedsLayout()
    glyphLayer.setNeedsDisplay()
  }

  /// Skia's fake-bold stroke width in device px at a size in device px (SkFloatInterpFunc, then size * scale, in Float); 0 when upright.
  func dragonBoldStroke(_ size: Double) -> Double {
    guard let b = dragonSyntheticBold, b.keys.count == 2, b.values.count == 2 else { return 0 }
    let s = Float(size), k0 = Float(b.keys[0]), k1 = Float(b.keys[1]), v0 = Float(b.values[0]), v1 = Float(b.values[1])
    let f: Float
    if s <= k0 { f = v0 } else if s > k1 { f = v1 } else { let t: Float = (s - k0) / (k1 - k0); let d: Float = (v1 - v0) * t; f = v0 + d }
    return Double(s * f)
  }

  /// The engine's data at the device scale: the instance font, the face id it is, and the placed lines.
  public func dragonConfigure(font: UIFont, face: String, lines: [DragonLineSpec], scale: Double) {
    dragonFont = font
    dragonFace = face
    specs = lines
    self.scale = scale
    glyphLayer.contentsScale = CGFloat(scale)
    setNeedsLayout()
    glyphLayer.setNeedsDisplay()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    glyphLayer.frame = dragonInkFrame()
    glyphLayer.setNeedsDisplay()
  }

  /// The bounds grown to every line's ink (the font's bounding box at each glyph origin) plus 2 device px of antialiasing, with
  /// edges on whole device px so the glyph origins keep their fractional positions.
  func dragonInkFrame() -> CGRect {
    var r = bounds
    if let font = dragonFont {
      // A sheared glyph's ink reaches shear times its height above (right) and below (left) the baseline.
      let upright = CTFontGetBoundingBox(font as CTFont)
      let k = CGFloat(dragonGlyphShear)
      let box = CGRect(x: upright.minX + min(k * upright.minY, k * upright.maxY), y: upright.minY, width: upright.width + abs(k) * upright.height, height: upright.height)
      func y(_ l: DragonLineSpec) -> CGFloat { return CGFloat((l.baseline + dragonGlyphPlantYDevicePx) / scale) }
      func ink(_ xs: [Double], _ y: CGFloat, _ b: CGRect) {
        guard let lo = xs.min(), let hi = xs.max() else { return }
        let x0 = CGFloat((lo + dragonGlyphPlantDevicePx) / scale) + b.minX
        let x1 = CGFloat((hi + dragonGlyphPlantDevicePx) / scale) + b.maxX
        r = r.union(CGRect(x: x0, y: y - b.maxY, width: x1 - x0, height: b.height))
      }
      // A fake-bold stroke reaches past the outline by at most its miter limit (4) times half its width.
      // A text stroke reaches half its width past the outline (an Ahem box keeps its right angles); its whole width covers that.
      func grown(_ b: CGRect, _ sizeDevicePx: Double) -> CGRect {
        let h = CGFloat(2 * dragonBoldStroke(sizeDevicePx) / scale + (dragonTextStroke?.width ?? 0))
        return b.insetBy(dx: -h, dy: -h)
      }
      for l in specs {
        ink(l.xs, y(l), grown(box, Double(font.pointSize) * scale))
        if l.ellipsisGlyphs.isEmpty { continue }
        if l.ellipsisFace == dragonFace {
          let k = CGFloat(l.ellipsisSize / scale) / font.pointSize
          ink(l.ellipsisXs, y(l), grown(CGRect(x: box.minX * k, y: box.minY * k, width: box.width * k, height: box.height * k), l.ellipsisSize))
        } else {
          let other = CTFontGetBoundingBox(DragonBridge.shared.font(face: l.ellipsisFace, pointSize: CGFloat(l.ellipsisSize / scale)) as CTFont)
          ink(l.ellipsisXs, y(l), grown(CGRect(x: other.minX + min(k * other.minY, k * other.maxY), y: other.minY, width: other.width + abs(k) * other.height, height: other.height), l.ellipsisSize))
        }
      }
    }
    let s = CGFloat(scale)
    let pad: CGFloat = 2
    let left = (floor(r.minX * s) - pad) / s
    let top = (floor(r.minY * s) - pad) / s
    return CGRect(x: left, y: top, width: (ceil(r.maxX * s) + pad) / s - left, height: (ceil(r.maxY * s) + pad) / s - top)
  }

  /// Draws the lines in view coordinates (the glyph layer translates its context to them).
  func dragonDrawGlyphs(in ctx: CGContext) {
    guard let font = dragonFont, let color = dragonTextColor else { return }
    let ct = font as CTFont
    // Glyphs at the engine's fractional x: Core Graphics otherwise floors each glyph origin to a whole device px (T093 addendum F3).
    ctx.setAllowsFontSubpixelPositioning(true)
    ctx.setShouldSubpixelPositionFonts(true)
    ctx.setShouldSubpixelQuantizeFonts(false)
    // TXT-W: Skia strokes and fills a fake-bold outline as one path, so a translucent colour is drawn opaque in a layer at its alpha. One
    // layer covers the run while Chrome composites each glyph alone, so the compiler refuses a translucent synthetic bold
    // (computed-checks.ts); the layer keeps stroke and fill from blending twice.
    let bold = dragonSyntheticBold != nil
    let alpha = color.cgColor.alpha
    let paint = bold ? (color.cgColor.copy(alpha: 1) ?? color.cgColor) : color.cgColor
    if bold && alpha < 1 {
      ctx.setAlpha(alpha)
      ctx.beginTransparencyLayer(auxiliaryInfo: nil)
    }
    ctx.setFillColor(paint)
    ctx.setStrokeColor(paint)
    // y is up from the baseline here: a fake-bold run is each glyph's outline at its origin, stroked with a miter join and filled.
    func outline(_ f: CTFont, _ glyphs: [CGGlyph], _ at: [CGPoint]) -> CGPath {
      let path = CGMutablePath()
      for (g, p) in zip(glyphs, at) {
        var move = CGAffineTransform(translationX: p.x, y: p.y)
        if let one = CTFontCreatePathForGlyph(f, g, &move) { path.addPath(one) }
      }
      return path
    }
    func drawRun(_ f: CTFont, _ glyphs: [CGGlyph], _ at: [CGPoint], _ sizeDevicePx: Double) {
      let w = dragonBoldStroke(sizeDevicePx)
      if w <= 0 {
        CTFontDrawGlyphs(f, glyphs, at, glyphs.count, ctx)
      } else {
        ctx.addPath(outline(f, glyphs, at))
        ctx.setLineWidth(CGFloat(w / scale))
        ctx.setLineJoin(.miter)
        ctx.setMiterLimit(4)
        ctx.drawPath(using: .fillStroke)
      }
      // TXT-FX: Chrome's stroke pass after the fill pass of the line, a miter join at limit 4 (GraphicsContext::DrawTextPasses).
      if let s = dragonTextStroke {
        ctx.saveGState()
        ctx.addPath(outline(f, glyphs, at))
        ctx.setLineWidth(CGFloat(dragonStrokeDeviceWidth / scale))
        ctx.setLineJoin(.miter)
        ctx.setMiterLimit(4)
        ctx.setStrokeColor(dragonUIColor(s.color).cgColor)
        ctx.strokePath()
        ctx.restoreGState()
      }
    }
    for l in specs {
      ctx.saveGState()
      ctx.textMatrix = .identity
      ctx.translateBy(x: 0, y: CGFloat((l.baseline + dragonGlyphPlantYDevicePx) / scale))
      ctx.scaleBy(x: 1, y: -1)
      // y is up from the baseline here and every glyph origin is at y 0, so the shear moves only the outlines.
      if dragonGlyphShear != 0 { ctx.concatenate(CGAffineTransform(a: 1, b: 0, c: CGFloat(dragonGlyphShear), d: 1, tx: 0, ty: 0)) }
      let positions = l.xs.map { CGPoint(x: CGFloat(($0 + dragonGlyphPlantDevicePx) / scale), y: 0) }
      if !l.sizes.isEmpty {
        dragonDrawSized(ct, l, positions, ctx)
        ctx.restoreGState()
        continue
      }
      if !l.glyphs.isEmpty { drawRun(ct, l.glyphs, positions, Double(font.pointSize) * scale) }
      if !l.ellipsisGlyphs.isEmpty {
        let dots = l.ellipsisXs.map { CGPoint(x: CGFloat(($0 + dragonGlyphPlantDevicePx) / scale), y: 0) }
        // The ellipsis is in its line's font, whose face can differ from this text's (truncate.ts).
        let dotsFont = l.ellipsisFace == dragonFace ? CTFontCreateCopyWithAttributes(ct, CGFloat(l.ellipsisSize / scale), nil, nil) : DragonBridge.shared.font(face: l.ellipsisFace, pointSize: CGFloat(l.ellipsisSize / scale)) as CTFont
        drawRun(dotsFont, l.ellipsisGlyphs, dots, l.ellipsisSize)
      }
      ctx.restoreGState()
    }
    if bold && alpha < 1 { ctx.endTransparencyLayer() }
  }

  /// Small caps: each run of glyphs at one instance size is drawn with the font at that size (the compiler refuses an ellipsis with it).
  func dragonDrawSized(_ ct: CTFont, _ l: DragonLineSpec, _ positions: [CGPoint], _ ctx: CGContext) {
    var k = 0
    while k < l.glyphs.count {
      var e = k + 1
      while e < l.glyphs.count && l.sizes[e] == l.sizes[k] { e += 1 }
      let f = l.sizes[k] == 0 ? ct : CTFontCreateCopyWithAttributes(ct, CGFloat(l.sizes[k] / scale), nil, nil)
      CTFontDrawGlyphs(f, Array(l.glyphs[k..<e]), Array(positions[k..<e]), e - k, ctx)
      k = e
    }
  }

  public func dragonApplied() -> DumpJsonObject {
    var out: DumpJsonObject = [
      // The face id when the live font is that face's (its PostScript name), else the live font's own name, which no expected dump holds.
      ("font", dragonFont.map { DumpJson.object([("name", .string($0.fontName == DragonBridge.shared.facePostScriptName(dragonFace) ? dragonFace : $0.fontName)), ("pointSize", .number(Double($0.pointSize)))]) } ?? .null),
      ("foregroundColor", dragonColorJson(dragonTextColor)),
    ]
    if dragonGlyphShear != 0 { out.append(("glyphShear", .number(dragonGlyphShear))) }
    if let b = dragonSyntheticBold { out.append(("syntheticBold", .object([("keys", .array(b.keys.map { DumpJson.number($0) })), ("values", .array(b.values.map { DumpJson.number($0) }))]))) }
    if let s = dragonTextStroke { out.append(("textStroke", .object([("deviceWidth", .number(dragonStrokeDeviceWidth)), ("color", dragonRGBAJson(s.color))]))) }
    return out
  }
}
`;

const SWIFT_BRIDGE = String.raw`import UIKit
import CoreText
import CryptoKit

/// A real face bundled as DragonFaces/<sha256 hex>.ttf (TXT1a-2 phase R), whose face id is sha256:<hex>: its FontData read from its
/// own tables as the host reads them (text-shaper-host.ts fontDataOf; the shaped measurer reads no per-code-point advances), and the
/// descriptor Core Text draws it from.
public struct DragonFace {
  public let id: String
  public let data: FontData
  public let postScriptName: String
  let descriptor: CTFontDescriptor
}

/// The bundle directory of the real faces, each named by the sha256 of its bytes.
public let dragonFaceDirectory = "DragonFaces"

/// Loads a bundled real face. Its bytes must hash to its name (T056 R8), it must be one static TrueType face, map x and 0, and have
/// OS/2 version 2 or later (sCapHeight), as the host's FontData requires; anything else stops the run.
func dragonLoadFace(_ url: URL) -> DragonFace {
  let hex = url.deletingPathExtension().lastPathComponent
  let what = "\(dragonFaceDirectory)/\(url.lastPathComponent)"
  guard let bytes = try? Data(contentsOf: url) else { fatalError("dragon bridge: \(what) cannot be read") }
  let sha = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
  if sha != hex { fatalError("dragon bridge: \(what) has sha256 \(sha), not the one it is named by") }
  guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor], descriptors.count == 1, let descriptor = descriptors.first else { fatalError("dragon bridge: \(what) is not one font") }
  let probe = CTFontCreateWithFontDescriptor(descriptor, 16, nil)
  // A variable face is refused natively (T056 R8); Dragon draws only static faces.
  if CTFontCopyTable(probe, CTFontTableTag(kCTFontTableFvar), []) != nil { fatalError("dragon bridge: \(what) is a variable face") }
  func table(_ tag: CTFontTableTag, _ name: String) -> [UInt8] {
    guard let t = CTFontCopyTable(probe, tag, []) as Data? else { fatalError("dragon bridge: \(what) has no \(name) table") }
    return [UInt8](t)
  }
  let head = table(CTFontTableTag(kCTFontTableHead), "head")
  let hhea = table(CTFontTableTag(kCTFontTableHhea), "hhea")
  let cmap = table(CTFontTableTag(kCTFontTableCmap), "cmap")
  let hmtx = table(CTFontTableTag(kCTFontTableHmtx), "hmtx")
  let os2 = table(CTFontTableTag(kCTFontTableOS2), "OS/2")
  let loca = table(CTFontTableTag(kCTFontTableLoca), "loca")
  let glyf = table(CTFontTableTag(kCTFontTableGlyf), "glyf")
  if dragonU16(os2, 0) < 2 { fatalError("dragon bridge: \(what) has OS/2 version \(dragonU16(os2, 0)), which has no sCapHeight") }
  if dragonGlyph(cmap: cmap, 0x78) == 0 || dragonGlyph(cmap: cmap, 0x30) == 0 { fatalError("dragon bridge: \(what) maps no glyph to x or 0") }
  let header = dragonFontHeader(head: head, hhea: hhea)
  let units = dragonMetricUnits(head: head, hhea: hhea, hmtx: hmtx, cmap: cmap, os2: os2, loca: loca, glyf: glyf)
  let ellipsis = dragonGlyph(cmap: cmap, 0x2026)
  let data = dragonFontData(unitsPerEm: header.unitsPerEm, ascent: header.ascent, descent: header.descent, lineGap: header.lineGap, advances: [], xHeight: units.xHeight, capHeight: units.capHeight, zeroAdvance: units.zeroAdvance, ellipsisAdvance: ellipsis == 0 ? -1 : dragonAdvance(hhea: hhea, hmtx: hmtx, ellipsis))
  return DragonFace(id: "sha256:" + hex, data: data, postScriptName: CTFontCopyPostScriptName(probe) as String, descriptor: descriptor)
}

/// The measurer bridge (R4): raw data read from the bundled Ahem's tables through Core Text (head, hhea, cmap, hmtx), fed to the translated
/// measurer with the darwin-arm64 platform rules. It never uses the platform's rounded line metrics. With a host HarfBuzz (shaper) the
/// measurer is the translated shaped measurer over Ahem and every bundled real face (faces), and text views draw its glyphs; without
/// one, the font-data measurer and cmap and hmtx (Ahem only).
public final class DragonBridge {
  /// The host's HarfBuzz (T056 R1), set before the bridge is first used; the bridge reads it once.
  public static var shaper: GlyphShaper? = nil
  public static let shared = DragonBridge()
  public let postScriptName: String
  public let fontSha256: String
  public let data: FontData
  public let selfCheck: [String]
  private let layoutShaper: GlyphShaper?
  private let fontDataMeasurer: TextMeasurer
  /// The bundled real faces by face id (sha256:<hex>), in the bundle's DragonFaces directory.
  public let faces: [String: DragonFace]
  /// The measurer of one layout. Shaped, a fresh one per read: its shaped items are cached per layout, as the host's are.
  public var measurer: TextMeasurer {
    guard let s = layoutShaper else { return fontDataMeasurer }
    let real = faces.keys.sorted().map { (JsString($0), faces[$0]!.data) }
    return try! platform_deviceShapedMeasurer(JsStringMap([(text_AHEM_FACE_ID, data)] + real), s)
  }
  /// Whether measurer shapes with the host's HarfBuzz, so a text view draws the shaped glyph ids (shaping_pieceGlyphs).
  public var shaped: Bool { return layoutShaper != nil }
  private let descriptor: CTFontDescriptor
  private let cmapTable: [UInt8]
  private let hheaTable: [UInt8]
  private let hmtxTable: [UInt8]
  private init() {
    guard let url = Bundle.main.url(forResource: "Ahem", withExtension: "ttf") else { fatalError("dragon bridge: Ahem.ttf is not bundled") }
    guard let bytes = try? Data(contentsOf: url) else { fatalError("dragon bridge: Ahem.ttf cannot be read") }
    fontSha256 = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    var error: Unmanaged<CFError>?
    if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error) { fatalError("dragon bridge: CTFontManagerRegisterFontsForURL failed: \(String(describing: error?.takeRetainedValue()))") }
    guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor], let first = descriptors.first else { fatalError("dragon bridge: no font in Ahem.ttf") }
    descriptor = first
    let probe = CTFontCreateWithFontDescriptor(descriptor, 16, nil)
    guard let headData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableHead), []) as Data?, let hheaData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableHhea), []) as Data? else { fatalError("dragon bridge: head or hhea is missing") }
    let header = dragonFontHeader(head: [UInt8](headData), hhea: [UInt8](hheaData))
    // Advances in font units: the font at size = unitsPerEm advances each glyph by its units.
    let font = CTFontCreateWithFontDescriptor(descriptor, CGFloat(header.unitsPerEm), nil)
    postScriptName = CTFontCopyPostScriptName(font) as String
    // Advances in integer font units from the font's own cmap and hmtx (PM ruling, option a): the units Chrome's HarfBuzz scales
    // by size / unitsPerEm. Core Text typesetting is only an evidence probe (record()).
    guard let cmapData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableCmap), []) as Data?, let hmtxData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableHmtx), []) as Data? else { fatalError("dragon bridge: cmap or hmtx is missing") }
    let cmap = [UInt8](cmapData)
    let hmtx = [UInt8](hmtxData)
    let hhea = [UInt8](hheaData)
    cmapTable = cmap
    hheaTable = hhea
    hmtxTable = hmtx
    var advances: [Double] = []
    for cp in try! text_coveredCodePoints().items {
      let gid = dragonGlyph(cmap: cmap, Int(cp))
      advances.append(gid == 0 ? -1 : dragonAdvance(hhea: hhea, hmtx: hmtx, gid))
    }
    guard let os2Data = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableOS2), []) as Data?, let locaData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableLoca), []) as Data?, let glyfData = CTFontCopyTable(probe, CTFontTableTag(kCTFontTableGlyf), []) as Data? else { fatalError("dragon bridge: OS/2, loca or glyf is missing") }
    let units = dragonMetricUnits(head: [UInt8](headData), hhea: hhea, hmtx: hmtx, cmap: cmap, os2: [UInt8](os2Data), loca: [UInt8](locaData), glyf: [UInt8](glyfData))
    // The ellipsis text-overflow draws (U+2026), measured only when the font maps it.
    let ellipsis = dragonGlyph(cmap: cmap, 0x2026)
    data = dragonFontData(unitsPerEm: header.unitsPerEm, ascent: header.ascent, descent: header.descent, lineGap: header.lineGap, advances: advances, xHeight: units.xHeight, capHeight: units.capHeight, zeroAdvance: units.zeroAdvance, ellipsisAdvance: ellipsis == 0 ? -1 : dragonAdvance(hhea: hhea, hmtx: hmtx, ellipsis))
    selfCheck = dragonSelfCheck(data)
    layoutShaper = DragonBridge.shaper
    fontDataMeasurer = try! text_fontDataMeasurer(data, AhemRuleFaults(false, false))
    var loaded: [String: DragonFace] = [:]
    for url in Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: dragonFaceDirectory) ?? [] {
      let f = dragonLoadFace(url)
      loaded[f.id] = f
    }
    faces = loaded
  }
  /// The face's FontData, as the measurer reads it; nil for a face the app does not bundle.
  public func faceData(_ face: String) -> FontData? {
    return face == text_AHEM_FACE_ID.description ? data : faces[face]?.data
  }
  /// The PostScript name of a face Dragon draws (Ahem or a bundled real face); nil for any other.
  public func facePostScriptName(_ face: String) -> String? {
    return face == text_AHEM_FACE_ID.description ? postScriptName : faces[face]?.postScriptName
  }
  /// A face Dragon draws at a point size: the registered Ahem, or a bundled real face from its own descriptor.
  public func font(face: String, pointSize: CGFloat) -> UIFont {
    if face == text_AHEM_FACE_ID.description { return font(pointSize: pointSize) }
    guard let f = faces[face] else { fatalError("dragon bridge: no bundled face \(face)") }
    return CTFontCreateWithFontDescriptor(f.descriptor, pointSize, nil) as UIFont
  }
  /// The glyph id of a code point (cmap); 0 when the font does not map it.
  public func glyph(_ cp: Int) -> Int { return dragonGlyph(cmap: cmapTable, cp) }
  /// A glyph's advance in font units (hmtx).
  public func advanceUnits(_ gid: Int) -> Double { return dragonAdvance(hhea: hheaTable, hmtx: hmtxTable, gid) }
  /// The registered Ahem at a point size.
  public func font(pointSize: CGFloat) -> UIFont {
    guard let f = UIFont(name: postScriptName, size: pointSize) else { fatalError("dragon bridge: UIFont(name: \(postScriptName)) is nil") }
    return f
  }
  /// The self-check record written beside the dumps.
  public func record(platform: String) -> String {
    var w = DumpJsonWriter()
    w.beginObject()
    w.key("platform"); w.string(platform, nonEmpty: true, path: "bridge.platform")
    w.key("ruleKey"); w.string("darwin-arm64", nonEmpty: true, path: "bridge.ruleKey")
    w.key("postScriptName"); w.string(postScriptName, nonEmpty: true, path: "bridge.postScriptName")
    w.key("fontSha256"); w.string(fontSha256, nonEmpty: true, path: "bridge.fontSha256")
    w.key("unitsPerEm"); w.number(data.unitsPerEm, path: "bridge.unitsPerEm")
    w.key("ascent"); w.number(data.ascent, path: "bridge.ascent")
    w.key("descent"); w.number(data.descent, path: "bridge.descent")
    w.key("lineGap"); w.number(data.lineGap, path: "bridge.lineGap")
    w.key("advances"); w.array(data.advances.items, length: nil, path: "bridge.advances") { x, w in w.number(x, path: "bridge.advances[]") }
    w.key("probe"); w.array([10.0, 26.25, 100.0, 256.0, 257.0, 512.0, 1000.0, 2048.0], length: nil, path: "bridge.probe") { size, w in
      // Evidence only, never an input: the typeset advance of U+0058 at other point sizes, in font units.
      let f = CTFontCreateWithFontDescriptor(descriptor, CGFloat(size), nil)
      let attributed = NSAttributedString(string: "X", attributes: [NSAttributedString.Key(kCTFontAttributeName as String): f])
      let line = CTTypesetterCreateLine(CTTypesetterCreateWithAttributedString(attributed), CFRange(location: 0, length: 0))
      w.beginObject()
      w.key("textSize"); w.number(size, path: "bridge.probe.textSize")
      w.key("advanceUnits"); w.number(Double(CTLineGetTypographicBounds(line, nil, nil, nil)) * data.unitsPerEm / size, path: "bridge.probe.advanceUnits")
      w.endObject()
    }
    w.key("selfCheck"); w.string(selfCheck.isEmpty ? "pass" : "fail", nonEmpty: true, path: "bridge.selfCheck")
    w.key("mismatches"); w.array(selfCheck, length: nil, path: "bridge.mismatches") { x, w in w.string(x, nonEmpty: true, path: "bridge.mismatches[]") }
    w.endObject()
    return w.text
  }
}
`;

const SWIFT_TREE = String.raw`import UIKit
import CryptoKit

/// One compiled case in the app: its identity, the engine input as typed constructor calls, and the view-building function.
public struct DragonCase {
  public let id: String
  public let fixture: String
  public let direction: String
  public let compilerDigest: String
  public let viewport: (width: Double, height: Double)
  public let expectedDigests: [Double: String]
  public let input: (Double) -> LayoutInput
  public let build: (DragonTree) -> Void
  public init(id: String, fixture: String, direction: String, compilerDigest: String, viewport: (width: Double, height: Double), expectedDigests: [Double: String], input: @escaping (Double) -> LayoutInput, build: @escaping (DragonTree) -> Void) {
    self.id = id; self.fixture = fixture; self.direction = direction; self.compilerDigest = compilerDigest; self.viewport = viewport
    self.expectedDigests = expectedDigests; self.input = input; self.build = build
  }
  /// The digest of the expected dump at a device scale; an unknown scale fails loudly.
  public func expectedDigest(scale: Double) -> String {
    guard let d = expectedDigests[scale] else { fatalError("dragon: case \(id) has no expected dump at scale \(scale) (known: \(expectedDigests.keys.sorted()))") }
    return d
  }
}

/// css-env-1 env(safe-area-inset-*) on iOS: how far the window's safe-area insets (status bar, home indicator, sensor housing; in
/// points, which are CSS px) reach into container's bounds, side by side. The window's insets, not the view's: a view controller's
/// bars and additionalSafeAreaInsets are app chrome, not the device's unsafe area, and Android reads the window's too. A container
/// laid out inside the insets, or not in a window yet, reads 0 on every side, as a page without viewport-fit=cover does (P7).
public func dragonSafeArea(_ container: UIView) -> SafeAreaInsets {
  guard let w = container.window else { return SafeAreaInsets(0.0, 0.0, 0.0, 0.0) }
  let i = w.safeAreaInsets
  let r = container.convert(container.bounds, to: w)
  let b = w.bounds
  func css(_ v: CGFloat) -> Double { return Double(max(0, v)) }
  // Each side's unsafe band is the window's own edge strip: a container reaching past the window's edge is not under a bar there.
  return SafeAreaInsets(css(min(i.top, r.maxY) - max(r.minY, 0)), css(min(r.maxX, b.width) - max(r.minX, b.width - i.right)), css(min(r.maxY, b.height) - max(r.minY, b.height - i.bottom)), css(min(i.left, r.maxX) - max(r.minX, 0)))
}

/// css-env-1: input with its safe-area insets replaced by a mount's measured ones.
public func dragonWithSafeArea(_ input: LayoutInput, _ s: SafeAreaInsets) -> LayoutInput {
  return LayoutInput(input.viewport, input.devicePixelRatio, input.viewportUnits, s, input.titlebarArea, input.rootFontSize, input.root)
}

/// css-env-1: whether two inset sets are equal side by side.
public func dragonSameInsets(_ a: SafeAreaInsets, _ b: SafeAreaInsets) -> Bool {
  return a.top == b.top && a.right == b.right && a.bottom == b.bottom && a.left == b.left
}

/// env(titlebar-area-*): input with the host's titlebar area, or none (nil), where each name takes its fallback.
public func dragonWithTitlebarArea(_ input: LayoutInput, _ t: TitlebarArea?) -> LayoutInput {
  return LayoutInput(input.viewport, input.devicePixelRatio, input.viewportUnits, input.safeArea, t, input.rootFontSize, input.root)
}

/// env(titlebar-area-*): whether two titlebar areas are equal, none equal to none only.
public func dragonSameTitlebarArea(_ a: TitlebarArea?, _ b: TitlebarArea?) -> Bool {
  guard let a = a, let b = b else { return a == nil && b == nil }
  return a.x == b.x && a.y == b.y && a.width == b.width && a.height == b.height
}

/// css-env-1: an empty view over a mount's stage that calls onChange whenever the stage's safe-area insets may have changed: the
/// stage entering a window, the window's insets changing (rotation, status bar, split view) or the stage resizing. The calls are
/// coalesced onto the next main-queue turn, never made inside UIKit's own callback. The mount then measures the stage again
/// (dragonSafeArea) and re-renders when the insets differ.
public final class DragonSafeAreaProbe: UIView {
  public var onChange: (() -> Void)?
  private var pending = false

  public init(stage: UIView) {
    super.init(frame: stage.bounds)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    autoresizingMask = [.flexibleWidth, .flexibleHeight]
    stage.insertSubview(self, at: 0)
  }

  required init?(coder: NSCoder) { fatalError("dragon: DragonSafeAreaProbe is built in code") }

  public override func didMoveToWindow() { super.didMoveToWindow(); changed() }
  public override func safeAreaInsetsDidChange() { super.safeAreaInsetsDidChange(); changed() }
  public override func layoutSubviews() { super.layoutSubviews(); changed() }

  private func changed() {
    if pending { return }
    pending = true
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.pending = false
      self.onChange?()
    }
  }
}

/// The native tree of one case: builds the views, applies the translated engine's snapped frames at the device scale, and reads
/// the dump back from the live tree.
public final class DragonTree {
  public let root = DragonRootView()
  private var views: [String: DragonNodeView] = [:]
  private var order: [String] = []
  private var parents: [String: String?] = [:]
  /// Per text view: each line's half-leading (its content top below the line top, INL1a: it differs by line), and the view's
  /// one ascent and descent.
  private var textMetrics: [String: (topsLU: [Double], ascent: Double, descent: Double)] = [:]
  /// Each inline box's fragments (INL1a): edges relative to the box's own snapped edges, and the line's baseline from the fragment top.
  private var inlineLines: [String: [(edges: [Double], baseline: Double)]] = [:]
  private var hosts: [String: String] = [:]
  private var companions: [String: [UIView]] = [:]
  /// REPL-r1: each runtimeSrc img of the last layout: its zoomed leaf, its content box in absolute LU and its snapped edges.
  private var runtimeLeaves: [String: (leaf: ReplacedLeaf, content: ObjectRect, edges: [Double])] = [:]
  /// css-env-1 env(safe-area-inset-*): the root view's insets in CSS px, measured from its container (dragonSafeArea) by a host
  /// before apply, which then replace the case input's own; nil keeps the input's (a mount's machine puts its insets there).
  public var safeArea: SafeAreaInsets? = nil
  /// env(titlebar-area-*): the host's titlebar area in CSS px from the root view's top left (beside the window controls), which
  /// replaces the case input's; nil keeps the input's (none unless a mount's machine put one there). Dragon cannot measure the
  /// window controls, so the host sets it.
  public var titlebarArea: TitlebarArea? = nil
  /// D3: whether the root scroller has a scroll range after the last layout, so Chrome composites its sticky boxes.
  public private(set) var rootScrolls = false
  public init() {}

  /// Hosting (PNT1): node id's view is added to host's container instead of its DOM parent's; frames stay absolute from the
  /// engine and the dump stays in DOM terms.
  public func host(_ id: String, _ host: String) { hosts[id] = host }
  /// A companion view placed directly beneath node id in the same host, with the node's frame (outer shadows, PNT1).
  public func companion(_ id: String, _ view: UIView) { companions[id, default: []].append(view) }
  /// A built node's view, for the runtime writers (RT-1, RT-2, RT-11).
  public func node(_ id: String) -> DragonNodeView? { return views[id] }
  /// A laid-out box's parent in the engine's box tree (its DOM parent, display: contents aside), wherever it is hosted.
  public func layoutParent(_ id: String) -> String? { return parents[id] ?? nil }
  /// REPL-r1: the imgs of the last layout whose src the app sets at run time.
  public var runtimeImageIds: [String] { return runtimeLeaves.keys.sorted() }

  /// REPL-r1: the image the app loaded for the img id whose src it sets at run time, decoded into 8-bit sRGB with its EXIF orientation
  /// applied, or nil when the img has no src. It is drawn into the engine's destination rect for its pixel size (paint.ts
  /// runtimeImagePaint) with no relayout: the layout never read the image. The image stays until the next call.
  public func setRuntimeImage(_ id: String, _ image: CGImage?) throws {
    guard let bv = views[id] as? DragonBoxView, let r = runtimeLeaves[id] else { fatalError("dragon: \(id) is not a laid-out img whose src is set at run time") }
    let n: [Double] = image.map { [Double($0.width), Double($0.height)] } ?? [0, 0]
    bv.dragonShowRuntimeImage(image, width: n[0], height: n[1], missing: image == nil)
    try placeRuntimeImage(bv, r.leaf, r.content, r.edges)
  }

  private func placeRuntimeImage(_ bv: DragonBoxView, _ leaf: ReplacedLeaf, _ content: ObjectRect, _ e: [Double]) throws {
    let p = try paint_runtimeImagePaint(leaf, content, bv.dragonImageNatural[0], bv.dragonImageNatural[1], bv.dragonScale)
    func rel(_ q: PixelRect) -> [Double] { return [q.x - e[0], q.y - e[1], q.width, q.height] }
    bv.dragonReplacedContent = rel(p.content)
    bv.dragonReplacedDest = rel(p.dest)
    bv.dragonReplacedDrawn = p.drawn.map(rel)
    bv.setNeedsDisplay()
  }

  public func boxNode(_ id: String, parent: String?, kind: String) -> DragonBoxView {
    let v = DragonBoxView(dragonId: id, kind: kind, parent: parent)
    views[id] = v
    return v
  }
  public func textNode(_ id: String, parent: String?, kind: String) -> DragonTextView {
    let v = DragonTextView(dragonId: id, kind: kind, parent: parent)
    views[id] = v
    // Visibility (T150a): the run follows its element, through an anonymous box, which inherits the element's value.
    var owner = parent.flatMap { views[$0] as? DragonBoxView }
    if let o = owner, o.dragonKind == "anonymous" { owner = o.dragonParent.flatMap { views[$0] as? DragonBoxView } }
    guard let o = owner else { fatalError("dragon: text \(id) has no built box \(parent ?? "nil") to take its visibility from") }
    o.dragonTextLeaves.append(v)
    v.isHidden = !o.dragonVisible
    return v
  }

  private static func isLine(_ r: LayoutRect) -> Bool {
    guard let p = r.parent else { return false }
    return r.id.description.hasPrefix(p.description + ":line")
  }

  /// Runs the translated engine at the device scale, snaps with the translated snapEdges and sets every frame relative to its
  /// native parent as CGFloat(edge - parentEdge) / scale. No Auto Layout.
  public func apply(_ given: LayoutInput, measurer: TextMeasurer, scale: Double, bridge: DragonBridge) throws {
    let insets = safeArea.map { dragonWithSafeArea(given, $0) } ?? given
    let input = titlebarArea.map { dragonWithTitlebarArea(insets, $0) } ?? insets
    let result = try layout_layout(input, measurer)
    if let refused = result as? LayoutResult_unsupported { fatalError("dragon: the engine refused the case: \(refused.unsupported.code) at \(refused.unsupported.nodeId): \(refused.unsupported.detail)") }
    guard let ok = result as? LayoutResult_ok else { fatalError("dragon: the engine gave no result") }
    let boxes = ok.boxes.items
    let snapped = try snap_snapEdges(ok.boxes).items
    let abs = try layout_absoluteRects(ok.boxes)
    // FORM-b: each menulist-button select's drop-down arrow in absolute device px, from the translated paint-menulist.ts menuListArrows.
    var arrows: [String: MenuListArrow] = [:]
    for a in try paintMenulist_menuListArrows(input, ok.boxes, measurer).items { arrows[a.id.description] = a.arrow }
    // TXT2-g: each line-clamp container's children as the layout clamped them, so a child's lines are placed as the layout did.
    let zoomed = try lineClamp_clampedInput(try layout_resolvedInput(input, measurer, block_NO_ENGINE_FAULTS), ok.boxes, measurer)
    var zBoxes: [String: LayoutBox] = [:]
    var zStyles: [String: LayoutStyle] = [:]
    var zLeaves: [(String, ReplacedLeaf)] = []
    var zParent: [String: String] = [:]
    // GEN-c: each list item's zoomed marker, by its rect id.
    var zMarkers: [String: ListMarker] = [:]
    // GEN-c: each text marker, by its text fragment's id (marker.ts markerTextId).
    var zMarkerTexts: [String: ListMarker] = [:]
    // A text leaf's, inline box's or <br>'s container is the block container of its inline formatting context, through any
    // inline boxes.
    var inlineIds = Set<String>()
    func walkInline(_ c: U_InlineBox_LineBreak_TextLeaf, _ container: String) {
      if let t = c as? TextLeaf { zParent[t.id.description] = container }
      else if let ib = c as? InlineBox {
        inlineIds.insert(ib.id.description)
        zParent[ib.id.description] = container
        for k in ib.children.items { walkInline(k, container) }
      } else if let br = c as? LineBreak { inlineIds.insert(br.id.description) }
    }
    func walk(_ b: LayoutBox) throws {
      zBoxes[b.id.description] = b
      zStyles[b.id.description] = b.style
      if let m = b.marker {
        zMarkers[m.id.description] = m
        if m.kind.description == "text" { zMarkerTexts[m.id.description + ":text0"] = m }
      }
      for c in b.children.items {
        if let cb = c as? LayoutBox { zParent[cb.id.description] = b.id.description; try walk(cb) }
        else if let cc = c as? ControlBox { zParent[cc.id.description] = b.id.description; try walk(try controls_controlAsBox(cc)) }
        else if let t = c as? TextLeaf { zParent[t.id.description] = b.id.description }
        else if let rl = c as? ReplacedLeaf { zParent[rl.id.description] = b.id.description; zStyles[rl.id.description] = rl.style; zLeaves.append((rl.id.description, rl)) }
        else if let ib = c as? InlineBox { walkInline(ib, b.id.description) }
        else if let br = c as? LineBreak { walkInline(br, b.id.description) }
      }
    }
    try walk(zoomed.root)
    // OVFL-B: each scroll container's offset range in device px, from the translated engine, for the scroll module's hook.
    var scrollRanges: [String: [Double]] = [:]
    let sr = try overflow_scrollRanges(input, measurer)
    if let no = sr as? ScrollRangesResult_refused { fatalError("dragon: the engine refused the scroll ranges at \(no.nodeId): \(no.detail)") }
    guard let srOk = sr as? ScrollRangesResult_ok else { fatalError("dragon: the engine gave no scroll ranges") }
    for g in srOk.ranges.items { scrollRanges[g.id.description] = [g.minX, g.maxX, g.minY, g.maxY] }
    var scrollRefusals: [String: String] = [:]
    for g in srOk.refused.items { scrollRefusals[g.id.description] = "the engine refused its scroll range at " + g.nodeId.description + ": " + g.detail.description }
    let lu = units_LU_PER_PX
    let s = scale
    let cg = CGFloat(scale)
    // BG2 R4: the root scroller's scrolling contents start at Chrome's scroll origin. In a right-to-left document that is the left
    // edge of the content overflowing to the left: the leftmost box or line no clipping box holds (html and body never clip here,
    // as their overflow propagates to the viewport); 0 otherwise (paint-samples/gradient.ts rootScrollX on the host).
    var rootX = 0.0
    if zoomed.root.style.direction.description == "rtl" {
      var parentOf: [String: String] = [:]
      for r in boxes { if let p = r.parent { parentOf[r.id.description] = p.description } }
      func depth(_ id: String) -> Int { var d = 0; var p = parentOf[id]; while let q = p { d += 1; p = parentOf[q] }; return d }
      for r in boxes {
        var held = false
        var p = parentOf[r.id.description]
        while let q = p, !held {
          if depth(q) >= 2, let bv = views[q] as? DragonBoxView, bv.dragonClipView != nil { held = true }
          p = parentOf[q]
        }
        if !held, let a = abs.get(r.id), a.x < rootX { rootX = a.x }
      }
      // Chrome's scroll origin is a whole point (ToFlooredPoint of the overflow's offset negated): the layer starts at the ceiling.
      rootX = (rootX / lu).rounded(.up) * lu + 0
    }
    rootScrolls = dragonViewportScrolls(boxes.map { r in (r.id.description, r.parent?.description, abs.get(r.id).map { [$0.x, $0.y, $0.x + $0.width, $0.y + $0.height] }) }, { id in zStyles[id]?.position.description == "fixed" }, { id in (views[id] as? DragonBoxView)?.dragonClipView != nil }, rtl: zoomed.root.style.direction.description == "rtl", width: input.viewport.width, height: input.viewport.height, lu: lu, scale: scale)
    root.frame = CGRect(x: 0, y: 0, width: CGFloat(input.viewport.width), height: CGFloat(input.viewport.height))
    var edges: [String: [Double]] = [:]
    var borders: [String: [Double]] = [:]
    var rects: [String: LayoutRect] = [:]
    // Content widths in LU, for the text breaking width: the border box minus borders and paddings (percentages of the parent's).
    var contentCache: [String: Double] = [:]
    // BG2: an absolutely positioned box's containing block width (CSS2 §10.1), the padding box of its nearest positioned ancestor
    // or the initial containing block, the viewport's for a fixed box (layout.ts containingBlock); nil for an in-flow box.
    func absoluteBasis(_ id: String) throws -> Double? {
      guard let z = zStyles[id] else { fatalError("dragon: no zoomed box \(id)") }
      if z.position.description == "fixed" { return try units_fromCssPx(zoomed.viewport.width) }
      if z.position.description != "absolute" { return nil }
      var at = zParent[id]
      while let a = at, let st = zStyles[a], st.position.description == "static" { at = zParent[a] }
      guard let a = at else { return try units_fromCssPx(zoomed.viewport.width) }
      guard let st = zStyles[a], let r = rects[a] else { fatalError("dragon: the containing block \(a) of \(id) is not placed") }
      let bor = try box_resolveBorder(st, zoomed.devicePixelRatio)
      return r.width - bor.left - bor.right
    }
    // What a box's percentage paddings resolve against, as the engine does: its absoluteBasis, or its parent's content width.
    func contentWidth(_ id: String) throws -> Double {
      if let c = contentCache[id] { return c }
      guard let z = zBoxes[id], let r = rects[id] else { fatalError("dragon: no box \(id)") }
      let pad = try box_resolvePadding(z.style, try paddingBasis(id))
      let bor = try box_resolveBorder(z.style, zoomed.devicePixelRatio)
      let w = r.width - bor.left - bor.right - pad.left - pad.right
      contentCache[id] = w
      return w
    }
    func paddingBasis(_ id: String) throws -> Double {
      if let b = try absoluteBasis(id) { return b }
      return try zParent[id].map { try contentWidth($0) } ?? units_fromCssPx(zoomed.viewport.width)
    }
    for (i, r) in boxes.enumerated() {
      if DragonTree.isLine(r) { continue }
      let id = r.id.description
      let e = snapped[i]
      guard let v = views[id] else { fatalError("dragon: the engine laid out \(id), which the program did not build") }
      edges[id] = [e.left, e.top, e.right, e.bottom]
      rects[id] = r
      order.append(id)
      parents[id] = r.parent?.description
      var container: UIView = root
      var origin = [0.0, 0.0]
      if let p = r.parent?.description {
        let h = hosts[id] ?? p
        guard let pv = views[h] as? DragonBoxView, let pe = edges[h], let pb = borders[h] else { fatalError("dragon: \(id) has no placed parent box \(h)") }
        container = pv.dragonContainer
        origin = pv.dragonClipView == nil ? [pe[0], pe[1]] : [pe[0] + pb[3], pe[1] + pb[0]]
      }
      let frame = CGRect(x: CGFloat(e.left - origin[0]) / cg, y: CGFloat(e.top - origin[1]) / cg, width: CGFloat(e.right - e.left) / cg, height: CGFloat(e.bottom - e.top) / cg)
      for c in companions[id] ?? [] {
        container.addSubview(c)
        c.frame = frame
      }
      container.addSubview(v)
      v.frame = frame
      if let bv = v as? DragonBoxView {
        // An inline box or <br> view is unpainted and has no borders (the compiler refuses inline box borders until INL1b) and no
        // paddings a background reads (the compiler refuses gradients on inline boxes); nor has a list marker's box (GEN-c).
        let px: [Double]
        let padding: [Double]
        if inlineIds.contains(id) || zMarkers[id] != nil { px = [0, 0, 0, 0]; padding = [0, 0, 0, 0] } else {
          guard let zs = zStyles[id] else { fatalError("dragon: no zoomed box \(id)") }
          let be = try box_resolveBorder(zs, zoomed.devicePixelRatio)
          px = [be.top / lu, be.right / lu, be.bottom / lu, be.left / lu]
          // BG2: the paddings (percentages of the containing block's content width), in LU.
          let pad = try box_resolvePadding(zs, try paddingBasis(id))
          padding = [pad.top, pad.right, pad.bottom, pad.left]
        }
        borders[id] = px
        bv.dragonScale = s
        // BG2: the unsnapped border box in LU.
        guard let a = abs.get(r.id) else { fatalError("dragon: no absolute rect for \(id)") }
        bv.dragonShape = DragonBoxShape(edges: [e.left, e.top, e.right, e.bottom], borders: px, size: [r.width / lu, r.height / lu], lu: [a.x, a.y, a.width, a.height], padding: padding, rootX: rootX, viewport: [input.viewport.width * scale, input.viewport.height * scale])
        bv.dragonScrollRange = scrollRanges[id]
        bv.dragonScrollRefusal = scrollRefusals[id]
        // GEN-c: a symbol marker's paint rect and coverage from the translated paint-marker.ts, at its box's absolute LU origin.
        if let m = zMarkers[id], m.kind.description == "symbol" {
          let mp = try paintMarker_markerSymbolPaint(block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, JsString("width")), m, a.x, a.y)
          bv.dragonMarkerRect = [mp.left - e.left, mp.top - e.top, mp.right - mp.left, mp.bottom - mp.top]
          bv.dragonMarkerCoverage = mp.coverage.items
        }
        if let a = arrows[id] { dragonSetSelectArrowGeometry(bv, a, e.left, e.top) }
        dragonAfterLayout(bv, bv.dragonShape, s)
        bv.setNeedsDisplay()
      }
    }
    // REPL-a: each replaced box's paint rects from its content box (border box less borders and padding against the parent's
    // content width), through the translated engine; the paint modules read them in their after-layout hooks and stages.
    runtimeLeaves = [:]
    for (id, leaf) in zLeaves {
      guard let bv = views[id] as? DragonBoxView, let e = edges[id], let a = abs.get(leaf.id), let pId = zParent[id] else { fatalError("dragon: replaced \(id) is not placed") }
      let pad = try box_resolvePadding(leaf.style, try contentWidth(pId))
      let bor = try box_resolveBorder(leaf.style, zoomed.devicePixelRatio)
      let content = ObjectRect(a.x + bor.left + pad.left, a.y + bor.top + pad.top, max(0, a.width - bor.left - bor.right - pad.left - pad.right), max(0, a.height - bor.top - bor.bottom - pad.top - pad.bottom))
      // An img the app's image sizes (natural kind runtime or followed) is exactly one the engine has no natural sizing for.
      if try replaced_naturalSizingOf(leaf) == nil {
        runtimeLeaves[id] = (leaf, content, e)
        try placeRuntimeImage(bv, leaf, content, e)
        dragonAfterLayout(bv, bv.dragonShape, s)
        continue
      }
      let p = try paint_replacedPaint(leaf, content)
      func rel(_ r: PixelRect) -> [Double] { return [r.x - e[0], r.y - e[1], r.width, r.height] }
      bv.dragonReplacedContent = rel(p.content)
      bv.dragonReplacedDest = rel(p.dest)
      bv.dragonReplacedDrawn = p.drawn.map(rel)
      dragonAfterLayout(bv, bv.dragonShape, s)
      bv.setNeedsDisplay()
    }
    for id in order {
      guard let tv = views[id] as? DragonTextView else { continue }
      let ctx = try block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, JsString("width"))
      // Dragon places every glyph from x (device px from the view's left): shaped, the glyph ids and advances are HarfBuzz's for
      // code points [from, to) (shaping_pieceGlyphs); otherwise cmap's ids advance by the instance size times the font-unit
      // advance / unitsPerEm, summed in float as textAdvanceAt does.
      func glyphRun(_ text: JsString, _ font: TextFont, _ from: Double, _ to: Double, _ x: Double, _ shifts: [Double], _ what: String) throws -> (glyphs: [CGGlyph], xs: [Double]) {
        // A justified line (text-align: justify) moves each glyph right by its code point's shift, the expansions before it.
        func shift(_ c: Int) -> Double { return shifts.isEmpty ? 0 : shifts[c] }
        var glyphs: [CGGlyph] = []
        var xs: [Double] = []
        if from >= to { return (glyphs, xs) }
        if bridge.shaped {
          let pg = try shaping_pieceGlyphs(measurer, text, font, from, to)
          guard let g = pg as? PieceGlyphs_okTrue else { fatalError("dragon: \(id) \(what): the shaped measurer refused its text: \((pg as! PieceGlyphs_okFalse).reason)") }
          for (j, gid) in g.glyphs.items.enumerated() {
            glyphs.append(CGGlyph(dragonCheckedInt(gid, "\(id) glyph id")))
            xs.append(x + g.xs.items[j] + shift(dragonCheckedInt(g.chars.items[j], "\(id) glyph code point")))
          }
        } else {
          let runSize = try units_platformFontSize(font.size)
          // Letter and word spacing follow each glyph as the engine adds them (text.ts letterSpacingAfter and wordSpacingAfter, 16.16).
          let spacing16 = try units_textRunLayoutUnit(font.letterSpacing)
          let word16 = try units_textRunLayoutUnit(font.wordSpacing)
          // Small caps: a lowercase letter is drawn uppercased at the small-caps size (text.ts smallCapsCodePoint and smallCapsFontSize).
          let smallSize = try font.smallCaps ? text_smallCapsFontSize(font.size) : runSize
          var pen: Float = 0
          for (n, sc) in Array(text.description.unicodeScalars)[Int(from)..<Int(to)].enumerated() {
            let drawn = try font.smallCaps ? text_smallCapsCodePoint(Double(sc.value)) : Double(sc.value)
            let gid = bridge.glyph(dragonCheckedInt(drawn, "\(id) small-caps code point"))
            glyphs.append(CGGlyph(gid))
            xs.append(x + Double(pen) + shift(n))
            let spacing = try text_letterSpacingAfter(Double(sc.value), spacing16) + text_wordSpacingAfter(Double(sc.value), word16)
            pen = pen + Float((drawn == Double(sc.value) ? runSize : smallSize) * bridge.advanceUnits(gid) / bridge.data.unitsPerEm) + Float(spacing / 65536)
          }
        }
        return (glyphs, xs)
      }
      // GEN-c: a text marker's text is one line at the engine's text fragment in the marker box (marker.ts layoutMarker): its whole
      // text from the fragment's left, on the marker line's baseline, in the marker's font. It has no decorations (computed-checks.ts).
      if let m = zMarkerTexts[id] {
        guard let e = edges[id], let mt = m.text, let ma = abs.get(m.id) else { fatalError("dragon: marker text \(id) is not placed") }
        let lines = boxes.enumerated().filter { DragonTree.isLine($0.element) && $0.element.parent?.description == id }
        guard lines.count == 1, let line = lines.first, let a = abs.get(line.element.id) else { fatalError("dragon: marker text \(id) has \(lines.count) line rects, not 1") }
        let i = line.offset
        let r = line.element
        let font = try inline_fontMetricsOf(ctx, m.id, m.font)
        let xLU = a.x - e[0] * lu
        let count = Double(mt.description.unicodeScalars.count)
        let run = try glyphRun(mt, try inline_fontOf(m.font), 0, count, xLU / lu, [], "marker")
        let top = try units_snapEdge(ma.y)
        let baseline = snapped[i].top + font.ascent / lu
        let spec = DragonLineSpec(text: mt.description, glyphs: run.glyphs, xs: run.xs, xLU: xLU, widthLU: r.width, top: top - e[1], baseline: baseline - e[1], start: 0, end: mt.description.utf16.count, ellipsisGlyphs: [], ellipsisXs: [], ellipsisSize: 0, ellipsisFace: "", sizes: [])
        textMetrics[id] = ([a.y - e[1] * lu], font.ascent / lu, font.descent / lu)
        tv.dragonConfigure(font: bridge.font(face: m.font.family.description, pointSize: CGFloat(try units_platformFontSize(m.font.size) / s)), face: m.font.family.description, lines: [spec], scale: s)
        continue
      }
      guard let pId = zParent[id], let p = zBoxes[pId], let e = edges[id] else { fatalError("dragon: text \(id) has no container") }
      // The engine's own lines: inline.ts placeLines (buildIfc, then placeIfcLines), translated, over the zoomed context. Each
      // line gives this leaf's piece; a piece's leaf index is into the same formatting context's leaves.
      let ifc = try inline_buildIfc(ctx, p)
      let leaves = ifc.leaves.items
      guard let li = leaves.firstIndex(where: { $0.id.description == id }) else { fatalError("dragon: no leaf \(id)") }
      let scalars = Array(leaves[li].text.description.unicodeScalars)
      func utf16(_ cp: Int) -> Int { return scalars[0..<cp].reduce(0) { $0 + $1.utf16.count } }
      let placed = try inline_placeIfcLines(ctx, p, ifc, try contentWidth(pId)).items
      let pieces = boxes.enumerated().filter { DragonTree.isLine($0.element) && $0.element.parent?.description == id }
      // The instance size of the leaf's computed font size in the resolved input (environment.ts), at the device scale.
      let size = try units_platformFontSize(leaves[li].font.size)
      var specs: [DragonLineSpec] = []
      // P6b: each painted fragment's accessible name and its rect in device px from the view's top-left.
      var axNames: [String] = []
      var axRects: [[Double]] = []
      // TDEC-b: each line's piece left, width and top in zoomed px from the root, for the after-text hooks; TDEC-d: its shown code
      // points and glyph pens in zoomed px from the root.
      var geometry: [[Double]] = []
      var geometryCps: [[Double]] = []
      var geometryPens: [[Double]] = []
      var viewMetrics: (topsLU: [Double], ascent: Double, descent: Double)? = nil
      var firstBaselineOffset: Double? = nil
      // Small caps: each glyph's instance size in device px, 0 for the view's font (none unless the font has small caps).
      func glyphSizes(_ text: JsString, _ font: TextFont, _ from: Double, _ to: Double, _ what: String) throws -> [Double] {
        if !font.smallCaps || from >= to { return [] }
        let runSize = try units_platformFontSize(font.size)
        if bridge.shaped {
          let pg = try shaping_pieceGlyphs(measurer, text, font, from, to)
          guard let g = pg as? PieceGlyphs_okTrue else { fatalError("dragon: \(id) \(what): the shaped measurer refused its text: \((pg as! PieceGlyphs_okFalse).reason)") }
          return g.sizes.items.map { $0 == runSize ? 0 : $0 }
        }
        let small = try text_smallCapsFontSize(font.size)
        return try Array(text.description.unicodeScalars)[Int(from)..<Int(to)].map { try text_smallCapsCodePoint(Double($0.value)) == Double($0.value) ? 0 : small }
      }
      let leafFont = try inline_leafFontOf(leaves[li])
      // P6b: a leaf text-overflow truncates is exposed whole (dragonSetAccessibleWhole).
      let elided = placed.contains { l in l.pieces.items.contains { Int($0.leaf) == li && $0.truncated } || (l.ellipsis.map { Int($0.leaf) == li } ?? false) }
      // Preserved text (TXT2-c) can give a leaf several pieces on one line: its text, its hanging spaces and its line feeds.
      for line in placed {
        for piece in line.pieces.items where Int(piece.leaf) == li {
        // One font per text view: every line's ascent and descent are the view's; its content top below the view top is the line's.
        if let m = viewMetrics, m.ascent != piece.ascent / lu || m.descent != piece.descent / lu { fatalError("dragon: \(id): line ascent \(piece.ascent / lu) and descent \(piece.descent / lu) differ from the text view's \(m.ascent) and \(m.descent)") }
        // TXT2-f: a truncated piece is two fragments, its whole run unpainted and then its painted part (inline.ts collectFragments);
        // the line's ellipsis follows the leaf it names, on the line's baseline in the line's font (truncate.ts).
        let widths = piece.truncated ? [piece.width, piece.truncatedWidth] : [piece.width]
        let ellipsis = line.ellipsis.flatMap { Int($0.leaf) == li ? $0 : nil }
        for (n, width) in widths.enumerated() {
          let k = specs.count
          if k >= pieces.count { fatalError("dragon: \(id): the engine's breaks give more lines than its layout (\(pieces.count))") }
          let (i, r) = pieces[k]
          if width != r.width { fatalError("dragon: \(id) line \(k): the engine's break gives width \(width) LU, its layout \(r.width) LU") }
          guard let a = abs.get(r.id) else { fatalError("dragon: no absolute rect for \(r.id)") }
          // The content top in LU below the view's snapped top, unsnapped like xLU: an atomic inline can put it off the device px grid.
          viewMetrics = ((viewMetrics?.topsLU ?? []) + [a.y - e[1] * lu], piece.ascent / lu, piece.descent / lu)
          let top = try units_snapEdge(a.y - (piece.top - line.top))
          var baseline = snapped[i].top + piece.ascent / lu
          // The single-run-baseline plant: every line takes the first line's baseline below its line top.
          if let f = firstBaselineOffset, dragonSingleRunBaselinePlant != 0 { baseline = top + f } else if firstBaselineOffset == nil { firstBaselineOffset = baseline - top }
          let xLU = a.x - e[0] * lu
          let painted = n == widths.count - 1
          let paintEnd = painted ? piece.paintEnd : piece.start
          let run = try glyphRun(leaves[li].text, leafFont, piece.start, paintEnd, xLU / lu, piece.shifts.items, "line \(k)")
          var dots: (glyphs: [CGGlyph], xs: [Double]) = ([], [])
          var dotsSize: Double = 0
          var dotsFace = ""
          if painted, let el = ellipsis {
            dots = try glyphRun(el.text, el.font, 0, Double(el.text.description.unicodeScalars.count), (xLU + el.x - piece.x) / lu, [], "ellipsis")
            dotsSize = try units_platformFontSize(el.font.size)
            dotsFace = el.font.family.description
          }
          let shown = Array(scalars[Int(piece.start)..<Int(paintEnd)])
          // TDEC-b, TDEC-d: one geometry entry per line, the painted fragment's.
          if painted {
            // A <br> ends the line: the collapsible spaces before it are removed, not hung (css-text-3 §4.1.3), so the name ends there.
            let nameEnd = !line.breaks.items.isEmpty && line.pieces.items.last === piece ? piece.visibleEnd : piece.end
            axNames.append(scalars[Int(piece.start)..<Int(nameEnd)].map { String($0) }.joined())
            axRects.append([a.x / lu - e[0], a.y / lu - e[1], a.width / lu, a.height / lu])
            geometry.append([a.x / lu, width / lu, a.y / lu])
            geometryCps.append(shown.map { Double($0.value) })
            geometryPens.append(run.xs.map { $0 + e[0] })
          }
          specs.append(DragonLineSpec(text: shown.map { String($0) }.joined(), glyphs: run.glyphs, xs: run.xs, xLU: xLU, widthLU: width, top: top - e[1], baseline: baseline - e[1], start: utf16(Int(piece.start)), end: utf16(Int(piece.end)), ellipsisGlyphs: dots.glyphs, ellipsisXs: dots.xs, ellipsisSize: dotsSize, ellipsisFace: dotsFace, sizes: try glyphSizes(leaves[li].text, leafFont, piece.start, paintEnd, "line \(k)")))
        }
        }
      }
      if specs.count != pieces.count { fatalError("dragon: \(id): the engine's breaks give \(specs.count) lines, its layout \(pieces.count)") }
      textMetrics[id] = viewMetrics
      // The leaf's face (Ahem or a bundled real face, as the measurer laid it out) at the instance size in points.
      tv.dragonConfigure(font: bridge.font(face: leafFont.family.description, pointSize: CGFloat(size / s)), face: leafFont.family.description, lines: specs, scale: s)
      if elided { tv.dragonSetAccessibleWhole(leaves[li].text.description) } else { tv.dragonSetAccessibleLines(names: axNames, rects: axRects, scale: s) }
      // TDEC-b: the after-text hooks get the engine geometry: the lines, the text's ascent and zoomed size, the container's strut
      // and its inline boxes' (the decorating fonts), and the text view's absolute device px origin.
      if let cv = views[pId] as? DragonBoxView, let strut = p.strut, let m = viewMetrics {
        var boxFonts: [String: [Double]] = [:]
        for (b, ib) in ifc.boxes.items.enumerated() { boxFonts[ib.id.description] = [ifc.boxMetrics.items[b].ascent / lu, ifc.boxMetrics.items[b].ascent / lu, ib.font.size] }
        dragonAfterText(cv, tv, DragonTextGeometry(id: id, lines: geometry, cps: geometryCps, pens: geometryPens, textFont: [m.ascent, m.ascent, leaves[li].font.size], strutFont: [ifc.strut.ascent / lu, ifc.strut.ascent / lu, strut.font.size], boxFonts: boxFonts, origin: [e[0], e[1]], scale: s))
      }
    }
    // Each inline box's fragments, one per line it is on (the engine's "<box>:line<j>"), with that line's baseline.
    inlineLines = [:]
    var fragments: [String: [Int]] = [:]
    for (i, r) in boxes.enumerated() where DragonTree.isLine(r) {
      if let p = r.parent?.description, inlineIds.contains(p) { fragments[p, default: []].append(i) }
    }
    for (bId, idx) in fragments {
      guard let pId = zParent[bId], let p = zBoxes[pId], let be = edges[bId] else { fatalError("dragon: inline box \(bId) has no container") }
      let ctx = try block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, JsString("width"))
      let ifc = try inline_buildIfc(ctx, p)
      guard let b = ifc.boxes.items.firstIndex(where: { $0.id.description == bId }) else { fatalError("dragon: no inline box \(bId) in \(pId)") }
      var offsets: [Double] = []
      let placedLines = try inline_placeIfcLines(ctx, p, ifc, try contentWidth(pId)).items
      for line in placedLines {
        for r in try inline_boxLineRects(ctx, ifc, line, Double(b)).items { offsets.append(line.baseline - r.y) }
      }
      // A context with no line box gives each inline box one empty fragment at the content start (inline.ts collectFragments),
      // on no line, so its baseline is its own top.
      if placedLines.isEmpty { offsets = [0] }
      if offsets.count != idx.count { fatalError("dragon: \(bId): the engine's lines give \(offsets.count) fragments, its layout \(idx.count)") }
      inlineLines[bId] = zip(idx, offsets).map { (i, o) in (edges: [snapped[i].left - be[0], snapped[i].top - be[1], snapped[i].right - be[0], snapped[i].bottom - be[1]], baseline: o / lu) }
    }
    dragonAfterTree(root)
  }

  /// The dump read back from the live tree: frames via dragonLayoutRect (transforms ignored), applied values from the live objects.
  /// environment (MQ-R1): a state mount's Dragon root view environment; nil for a layout case.
  public func dump(_ c: DragonCase, scale: Double, device: DumpDevice, pixels: DumpPixels, timing: DumpTiming, environment: DumpEnvironment? = nil) -> Dump {
    let s = scale
    var nodes: [DumpNodes] = []
    for id in order {
      guard let v = views[id] else { continue }
      let r = dragonLayoutRect(v, in: root)
      let l = dragonWholeDevicePx(Double(r.minX) * s, "\(id) left")
      let t = dragonWholeDevicePx(Double(r.minY) * s, "\(id) top")
      let rr = dragonWholeDevicePx(Double(r.maxX) * s, "\(id) right")
      let b = dragonWholeDevicePx(Double(r.maxY) * s, "\(id) bottom")
      var lines: [DumpNodesLines] = []
      if let tv = v as? DragonTextView, !tv.specs.isEmpty {
        guard let m = textMetrics[id] else { fatalError("dragon: \(id): a text view with lines has no line metrics") }
        // Each line as Dragon placed it in the live view: the run from the view's live position, snapped with the one snap rule.
        if m.topsLU.count != tv.specs.count { fatalError("dragon: \(id): \(m.topsLU.count) line metrics for \(tv.specs.count) lines") }
        for (k, x) in tv.specs.enumerated() {
          // The content box snapped from its LU edges like left and right (snapRect): at a fractional DPR its top below the
          // line top need not be whole device px (INL2a: an atomic inline sets the line's baseline).
          let top = try! units_snapEdge(t * units_LU_PER_PX + m.topsLU[k])
          let bottom = try! units_snapEdge(t * units_LU_PER_PX + m.topsLU[k] + (m.ascent + m.descent) * units_LU_PER_PX)
          let left = try! units_snapEdge(l * units_LU_PER_PX + x.xLU)
          let right = try! units_snapEdge(l * units_LU_PER_PX + x.xLU + x.widthLU)
          let baseline = t + x.baseline
          lines.append(DumpNodesLines(frame: DumpNodesLinesFrame(x: left / s, y: top / s, width: (right - left) / s, height: (bottom - top) / s), deviceEdges: DumpNodesLinesDeviceEdges(left: left, top: top, right: right, bottom: bottom), baseline: (baseline - top) / s, start: Double(x.start), end: Double(x.end)))
        }
      } else if let frags = inlineLines[id] {
        // An inline box's lines are its fragments, placed from the box view's live position; it has no text, so offsets 0 to 0.
        for f in frags {
          let e = [l + f.edges[0], t + f.edges[1], l + f.edges[2], t + f.edges[3]]
          lines.append(DumpNodesLines(frame: DumpNodesLinesFrame(x: e[0] / s, y: e[1] / s, width: (e[2] - e[0]) / s, height: (e[3] - e[1]) / s), deviceEdges: DumpNodesLinesDeviceEdges(left: e[0], top: e[1], right: e[2], bottom: e[3]), baseline: f.baseline / s, start: 0, end: 0))
        }
      }
      nodes.append(DumpNodes(id: id, parent: parents[id] ?? nil, kind: v.dragonKind, native: String(describing: type(of: v)), frame: DumpNodesFrame(x: l / s, y: t / s, width: (rr - l) / s, height: (b - t) / s), deviceEdges: DumpNodesDeviceEdges(left: l, top: t, right: rr, bottom: b), applied: v.dragonApplied(), lines: lines))
    }
    return Dump(lane: "ios-sim", case: DumpCase(id: c.id, fixture: c.fixture, dpr: s, viewport: DumpCaseViewport(width: c.viewport.width, height: c.viewport.height), direction: c.direction, compilerDigest: c.compilerDigest, expectedDigest: c.expectedDigest(scale: s)), device: device, nodes: nodes, pixels: pixels, timing: timing, environment: environment)
  }
}

/// A view's layout rect in root's coordinates with every layer transform ignored (PNT2): the dump's frames are the engine's
/// untransformed boxes, and a transform is paint, proven by the pixel lane and Chrome's content quads. Without transforms it equals
/// convert(bounds, to: root).
/// D3: whether the root scroller has a scroll range (Chrome's pixel-snapped scroll size past its client size): a box or line that
/// no clipping box below body holds and no fixed box carries reaches past the viewport's end edges, or its start edge in rtl.
func dragonViewportScrolls(_ boxes: [(String, String?, [Double]?)], _ fixed: (String) -> Bool, _ clips: (String) -> Bool, rtl: Bool, width: Double, height: Double, lu: Double, scale: Double) -> Bool {
  var parentOf: [String: String] = [:]
  for (id, p, _) in boxes { if let p { parentOf[id] = p } }
  func depth(_ id: String) -> Int { var d = 0; var p = parentOf[id]; while let q = p { d += 1; p = parentOf[q] }; return d }
  // The engine's rects are in device px already (the input carries the scale); the viewport is in CSS px.
  func px(_ v: Double) -> Double { return (v / lu + 0.5).rounded(.down) }
  func snap(_ css: Double) -> Double { return (css * scale + 0.5).rounded(.down) }
  for (id, _, rect) in boxes {
    if fixed(id) { continue }
    var out = false
    var p = parentOf[id]
    while let q = p, !out {
      if fixed(q) || (depth(q) >= 2 && clips(q)) { out = true }
      p = parentOf[q]
    }
    guard !out, let r = rect else { continue }
    if px(r[3]) > snap(height) || (rtl ? px(-r[0]) > 0 : px(r[2]) > snap(width)) { return true }
  }
  return false
}

public func dragonLayoutRect(_ v: UIView, in root: UIView) -> CGRect {
  var x = v.center.x - v.bounds.width * v.layer.anchorPoint.x
  var y = v.center.y - v.bounds.height * v.layer.anchorPoint.y
  var s = v.superview
  while let sv = s, sv !== root {
    x += sv.center.x - sv.bounds.width * sv.layer.anchorPoint.x - sv.bounds.origin.x
    y += sv.center.y - sv.bounds.height * sv.layer.anchorPoint.y - sv.bounds.origin.y
    s = sv.superview
  }
  if s !== root { fatalError("dragon: a dumped view is not inside the root") }
  return CGRect(x: x - root.bounds.origin.x, y: y - root.bounds.origin.y, width: v.bounds.width, height: v.bounds.height)
}

/// The compositor capture: drawHierarchy(afterScreenUpdates: true) of the fixture root into a declared sRGB RGBA8 CGContext
/// (layer.render is banned); the sha256 of the buffer and the pixels at the host-supplied points.
public func dragonCapture(_ view: UIView, scale: Double, points: [(x: Int, y: Int, rule: String)]) -> DumpPixels {
  let w = dragonCheckedInt(dragonWholeDevicePx(Double(view.bounds.width) * scale, "capture width"), "capture width")
  let h = dragonCheckedInt(dragonWholeDevicePx(Double(view.bounds.height) * scale, "capture height"), "capture height")
  var buf = [UInt8](repeating: 0, count: w * h * 4)
  guard let space = CGColorSpace(name: CGColorSpace.sRGB) else { fatalError("dragon: no sRGB colour space") }
  buf.withUnsafeMutableBytes { raw in
    guard let ctx = CGContext(data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fatalError("dragon: no RGBA8 context") }
    ctx.translateBy(x: 0, y: CGFloat(h))
    ctx.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
    UIGraphicsPushContext(ctx)
    if !view.drawHierarchy(in: view.bounds, afterScreenUpdates: true) { fatalError("dragon: drawHierarchy failed") }
    UIGraphicsPopContext()
  }
  let sha = SHA256.hash(data: Data(buf)).map { String(format: "%02x", $0) }.joined()
  let samples = points.map { p -> DumpPixelsSamples in
    if p.x < 0 || p.y < 0 || p.x >= w || p.y >= h { fatalError("dragon: sample point \(p.x),\(p.y) (\(p.rule)) is outside the \(w)x\(h) capture") }
    let i = (p.y * w + p.x) * 4
    return DumpPixelsSamples(x: Double(p.x), y: Double(p.y), rgba: [Double(buf[i]), Double(buf[i + 1]), Double(buf[i + 2]), Double(buf[i + 3])], rule: p.rule)
  }
  return DumpPixels(capture: "drawHierarchy", width: Double(w), height: Double(h), sha256: sha, samples: samples)
}

/// The host's run file (the P5 points protocol), tab separated: "case <id>" lines name the cases in order, "point <id> <x> <y>
/// <rule>" lines are a case's generated sample points in device px, and "hold 1" makes the app wait after each case until the host
/// has taken its OS screenshot (the host then writes release-<id> into DRAGON_OUT).
public struct DragonRun {
  public var ids: [String] = []
  public var points: [String: [(x: Int, y: Int, rule: String)]] = [:]
  public var hold = false
  public init() {}
}

public func dragonReadRun(_ path: String) -> DragonRun? {
  guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return nil }
  var r = DragonRun()
  for line in text.split(separator: "\n", omittingEmptySubsequences: true) {
    let f = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
    if f[0] == "case" && f.count == 2 { r.ids.append(f[1]); continue }
    if f[0] == "hold" && f.count == 2 { r.hold = f[1] == "1"; continue }
    guard f[0] == "point", f.count == 5, let x = Int(f[2]), let y = Int(f[3]) else { fatalError("dragon: bad run file line: \(line)") }
    r.points[f[1], default: []].append((x: x, y: y, rule: f[4]))
  }
  return r
}
`;

// ---------------------------------------------------------------- Kotlin (Android Views)

const KOTLIN_CHECKED = String.raw`package dev.dragon.views

/** The checked conversion from an engine Double to an Int: traps on a non-finite, non-integral or out-of-Int32 value. */
fun dragonCheckedInt(v: Double, what: String): Int {
  if (!v.isFinite() || kotlin.math.truncate(v) != v || v < -2147483648.0 || v > 2147483647.0) {
    throw IllegalStateException("dragonCheckedInt: " + what + " = " + v + " is not an Int32 integer")
  }
  return v.toInt()
}

/** Round half up to whole device px (Blink LayoutUnit::Round), for a live text extent the native text engine measured. */
fun dragonHalfUp(v: Double): Double = kotlin.math.floor(v + 0.5)

/** The whole device px covering a rect given as x, y, width, height in device px: left, top, right, bottom. */
fun dragonCoveringPx(r: DoubleArray): IntArray = intArrayOf(kotlin.math.floor(r[0]).toInt(), kotlin.math.floor(r[1]).toInt(), kotlin.math.ceil(r[0] + r[2]).toInt(), kotlin.math.ceil(r[1] + r[3]).toInt())
`;

const KOTLIN_FONT_TABLES = String.raw`package dev.dragon.views

import dev.dragon.layout.FontData
import dev.dragon.layout.text_AHEM_FONT_DATA
import dev.dragon.layout.text_coveredCodePoints

/** Big-endian reads of the sfnt tables the bridge supplies (head, hhea). */
fun dragonU16(b: ByteArray, o: Int): Double {
  if (o + 2 > b.size) throw IllegalStateException("dragon font table: read past the end at " + o)
  return (((b[o].toInt() and 0xff) shl 8) or (b[o + 1].toInt() and 0xff)).toDouble()
}
fun dragonI16(b: ByteArray, o: Int): Double {
  val u = dragonU16(b, o)
  return if (u >= 32768.0) u - 65536.0 else u
}

/** A table of an sfnt buffer, found in its table directory. */
fun dragonSfntTable(font: ByteArray, tag: String): ByteArray {
  val n = dragonU16(font, 4).toInt()
  for (i in 0 until n) {
    val at = 12 + 16 * i
    val t = String(font, at, 4, Charsets.US_ASCII)
    if (t == tag) {
      val off = ((font[at + 8].toInt() and 0xff) shl 24) or ((font[at + 9].toInt() and 0xff) shl 16) or ((font[at + 10].toInt() and 0xff) shl 8) or (font[at + 11].toInt() and 0xff)
      val len = ((font[at + 12].toInt() and 0xff) shl 24) or ((font[at + 13].toInt() and 0xff) shl 16) or ((font[at + 14].toInt() and 0xff) shl 8) or (font[at + 15].toInt() and 0xff)
      return font.copyOfRange(off, off + len)
    }
  }
  throw IllegalStateException("dragon font table: no " + tag + " table")
}

/** Whether an sfnt buffer's table directory lists a table. */
fun dragonHasSfntTable(font: ByteArray, tag: String): Boolean = (0 until dragonU16(font, 4).toInt()).any { String(font, 12 + 16 * it, 4, Charsets.US_ASCII) == tag }

/** unitsPerEm (head 18), ascender (hhea 4), descender (hhea 6, as a positive descent) and lineGap (hhea 8), in font units. */
fun dragonFontHeader(head: ByteArray, hhea: ByteArray): DoubleArray = doubleArrayOf(dragonU16(head, 18), dragonI16(hhea, 4), -dragonI16(hhea, 6), dragonI16(hhea, 8))

private fun u16(b: ByteArray, o: Int): Int = dragonU16(b, o).toInt()
private fun u32(b: ByteArray, o: Int): Int = (u16(b, o) shl 16) or u16(b, o + 2)

/** The glyph id of a code point from the cmap table (format 12, else format 4); 0 when it is not mapped. */
fun dragonGlyph(cmap: ByteArray, cp: Int): Int {
  val n = u16(cmap, 2)
  var f4 = -1
  var f12 = -1
  for (i in 0 until n) {
    val platform = u16(cmap, 4 + 8 * i)
    val encoding = u16(cmap, 6 + 8 * i)
    val off = u32(cmap, 8 + 8 * i)
    val format = u16(cmap, off)
    if (format == 12 && (platform == 0 || (platform == 3 && encoding == 10))) f12 = off
    if (format == 4 && (platform == 0 || (platform == 3 && encoding == 1)) && f4 < 0) f4 = off
  }
  if (f12 >= 0) {
    val groups = u32(cmap, f12 + 12)
    for (g in 0 until groups) {
      val at = f12 + 16 + 12 * g
      val start = u32(cmap, at)
      val end = u32(cmap, at + 4)
      if (cp in start..end) return u32(cmap, at + 8) + cp - start
    }
    return 0
  }
  if (f4 < 0 || cp > 0xffff) return 0
  val segX2 = u16(cmap, f4 + 6)
  for (k in 0 until segX2 / 2) {
    val end = u16(cmap, f4 + 14 + 2 * k)
    val start = u16(cmap, f4 + 16 + segX2 + 2 * k)
    if (cp < start || cp > end) continue
    val delta = u16(cmap, f4 + 16 + 2 * segX2 + 2 * k)
    val rangeAt = f4 + 16 + 3 * segX2 + 2 * k
    val range = u16(cmap, rangeAt)
    if (range == 0) return (cp + delta) and 0xffff
    val g = u16(cmap, rangeAt + range + 2 * (cp - start))
    return if (g == 0) 0 else (g + delta) and 0xffff
  }
  return 0
}

/** A glyph's advance in font units from hmtx (numberOfHMetrics is hhea 34; later glyphs repeat the last advance). */
fun dragonAdvance(hhea: ByteArray, hmtx: ByteArray, gid: Int): Double = dragonU16(hmtx, 4 * minOf(gid, u16(hhea, 34) - 1))

/**
 * The metrics font-relative units read, in font units (T005's rule): glyph x's glyf yMax (loca format from head 50), OS/2
 * sCapHeight (OS/2 88, version 2 or later) and the hmtx advance of glyph 0; 0 where the font has none.
 */
fun dragonMetricUnits(head: ByteArray, hhea: ByteArray, hmtx: ByteArray, cmap: ByteArray, os2: ByteArray, loca: ByteArray, glyf: ByteArray): DoubleArray {
  val x = dragonGlyph(cmap, 0x78)
  val long = dragonI16(head, 50) != 0.0
  val at = if (long) u32(loca, 4 * x) else u16(loca, 2 * x) * 2
  val next = if (long) u32(loca, 4 * x + 4) else u16(loca, 2 * x + 2) * 2
  val xHeight = if (x == 0 || next == at) 0.0 else dragonI16(glyf, at + 8)
  val capHeight = if (dragonU16(os2, 0) >= 2.0) dragonI16(os2, 88) else 0.0
  val zero = dragonGlyph(cmap, 0x30)
  return doubleArrayOf(xHeight, capHeight, if (zero == 0) 0.0 else dragonAdvance(hhea, hmtx, zero))
}

/** The raw data as the translated measurer's FontData. */
fun dragonFontData(unitsPerEm: Double, ascent: Double, descent: Double, lineGap: Double, advances: List<Double>, xHeight: Double, capHeight: Double, zeroAdvance: Double, ellipsisAdvance: Double): FontData = FontData(unitsPerEm, ascent, descent, lineGap, ArrayList(advances), xHeight, capHeight, zeroAdvance, ellipsisAdvance)

/** The bridge self-check: the raw data read from the bundled font equal the Ahem constants of the translated engine. */
fun dragonSelfCheck(d: FontData): List<String> {
  val want = text_AHEM_FONT_DATA
  val out = ArrayList<String>()
  if (d.unitsPerEm != want.unitsPerEm) out.add("unitsPerEm " + d.unitsPerEm + ", Ahem " + want.unitsPerEm)
  if (d.ascent != want.ascent) out.add("ascent " + d.ascent + ", Ahem " + want.ascent)
  if (d.descent != want.descent) out.add("descent " + d.descent + ", Ahem " + want.descent)
  if (d.lineGap != want.lineGap) out.add("lineGap " + d.lineGap + ", Ahem " + want.lineGap)
  if (d.xHeight != want.xHeight) out.add("xHeight " + d.xHeight + ", Ahem " + want.xHeight)
  if (d.capHeight != want.capHeight) out.add("capHeight " + d.capHeight + ", Ahem " + want.capHeight)
  if (d.zeroAdvance != want.zeroAdvance) out.add("zeroAdvance " + d.zeroAdvance + ", Ahem " + want.zeroAdvance)
  if (d.ellipsisAdvance != want.ellipsisAdvance) out.add("ellipsisAdvance " + d.ellipsisAdvance + ", Ahem " + want.ellipsisAdvance)
  val cps = text_coveredCodePoints()
  if (d.advances.size != want.advances.size) out.add("" + d.advances.size + " advances, Ahem " + want.advances.size)
  for (k in cps.indices) {
    if (k >= d.advances.size || k >= want.advances.size) break
    if (d.advances[k] != want.advances[k]) out.add("U+" + Integer.toHexString(cps[k].toInt()).uppercase() + " advance " + d.advances[k] + ", Ahem " + want.advances[k])
  }
  return out
}
`;

const kotlinViews = (): string => String.raw`package dev.dragon.views

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.text.TextPaint
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityNodeProvider
import dev.dragon.dump.DumpJson

class DragonRGBA8(val r: Int, val g: Int, val b: Int, val a: Int)

/** ARGB from RGBA8 channels. */
fun dragonArgb(c: DragonRGBA8): Int = (c.a shl 24) or (c.r shl 16) or (c.g shl 8) or c.b

fun dragonColorJson(argb: Int): DumpJson = DumpJson.Arr(listOf(DumpJson.Num(((argb shr 16) and 0xff).toDouble()), DumpJson.Num(((argb shr 8) and 0xff).toDouble()), DumpJson.Num((argb and 0xff).toDouble()), DumpJson.Num(((argb ushr 24) and 0xff).toDouble())))

fun dragonRGBAJson(c: DragonRGBA8): DumpJson = DumpJson.Arr(listOf(DumpJson.Num(c.r.toDouble()), DumpJson.Num(c.g.toDouble()), DumpJson.Num(c.b.toDouble()), DumpJson.Num(c.a.toDouble())))

/** A laid-out node's view: its compiler id, kind and parent, and its applied values read back from the live object. */
interface DragonNodeView {
  val dragonId: String
  val dragonKind: String
  val dragonParent: String?
  fun dragonApplied(): List<Pair<String, DumpJson>>
}

/** A Dragon ViewGroup: onMeasure and onLayout only apply the frames stored from the engine (ints relative to this group). */
open class DragonGroup(ctx: Context) : ViewGroup(ctx) {
  /** This view's frame in its native parent: left, top, right, bottom in device px. */
  val dragonFrame = IntArray(4)
  init {
    clipChildren = false
    clipToPadding = false
    setWillNotDraw(false)
  }
  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (DragonGroups.backdropSkip.contains(child)) return false
    if (child is DragonClipView && !canvas.isHardwareAccelerated && (child.scrollX != 0 || child.scrollY != 0) && child.visibility == View.VISIBLE && child.alpha == 1f && child.matrix.isIdentity) {
      // A software draw applies clipBounds without the scroll offset (View.draw: "clip bounds ignore scroll"), hiding what scrolled in.
      val s = canvas.save()
      canvas.translate((child.left - child.scrollX).toFloat(), (child.top - child.scrollY).toFloat())
      canvas.clipRect(child.scrollX, child.scrollY, child.scrollX + child.width, child.scrollY + child.height)
      child.draw(canvas)
      canvas.restoreToCount(s)
      return false
    }
    return super.drawChild(canvas, child, drawingTime)
  }
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    for (i in 0 until childCount) {
      val c = getChildAt(i)
      val f = dragonFrameOf(c)
      c.measure(MeasureSpec.makeMeasureSpec(f[2] - f[0], MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(f[3] - f[1], MeasureSpec.EXACTLY))
    }
    setMeasuredDimension(dragonFrame[2] - dragonFrame[0], dragonFrame[3] - dragonFrame[1])
  }
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (i in 0 until childCount) {
      val c = getChildAt(i)
      val f = dragonFrameOf(c)
      c.layout(f[0], f[1], f[2], f[3])
    }
  }
}

fun dragonFrameOf(v: View): IntArray = when (v) {
  is DragonGroup -> v.dragonFrame
  is DragonTextView -> v.dragonFrame
  is DragonGroupView -> v.dragonFrame
  else -> throw IllegalStateException("dragon: " + v.javaClass.name + " is not a Dragon view")
}

/** The initial containing block: the fixture root at the device origin, white like Chrome's canvas. */
class DragonRootView(ctx: Context) : DragonGroup(ctx) {
  init { background = ColorDrawable(0xffffffff.toInt()) }
}

/** css-overflow-3 §3: the padding box of an overflow: hidden node; its children are clipped to its bounds (clipBounds). */
open class DragonClipView(ctx: Context) : DragonGroup(ctx) {
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    clipBounds = Rect(0, 0, r - l, b - t)
    super.onLayout(changed, l, t, r, b)
  }
}

/**
 * The box geometry every paint stage and after-layout hook receives: the snapped border-box edges (left, top, right, bottom) and
 * the border widths (top, right, bottom, left) in device px, the eight corner radii in device px (horizontal then vertical,
 * top-left first), zero until the radius module fills them (PNT1), and the layout border-box size (width, height) in device px
 * before snapping, which percentage radii resolve against.
 */
class DragonBoxShape(val edges: DoubleArray, val borders: DoubleArray, val radii: DoubleArray = DoubleArray(8), val size: DoubleArray = DoubleArray(2), val lu: DoubleArray = DoubleArray(4), val padding: DoubleArray = DoubleArray(4), val rootX: Double = 0.0, val viewport: DoubleArray = DoubleArray(2))

/** A box: the background is a native ColorDrawable; every other paint is a paint module's (views/paint), drawn in CSS stage order. */
class DragonBoxView(ctx: Context, override val dragonId: String, override val dragonKind: String, override val dragonParent: String?) : DragonGroup(ctx), DragonNodeView {
  /** The shape of the last layout, passed to every paint stage. */
  var dragonShape = DragonBoxShape(DoubleArray(4), DoubleArray(4))
  /**
   * REPL-a: a replaced box's content box, destination rect and drawn part in device px relative to the box (x, y, width, height),
   * from the translated engine after layout (paint.ts replacedPaint); null for a box that is not replaced.
   */
  var dragonReplacedContent: DoubleArray? = null
  var dragonReplacedDest: DoubleArray? = null
  var dragonReplacedDrawn: DoubleArray? = null
  /** Whether the box paints its own decorations (visibility, T150a); set only by dragonVisibility. The view itself is never hidden. */
  var dragonVisible = true
  /** The text views whose runs this element's visibility governs (its own and its anonymous boxes'), from DragonTree.textNode. */
  val dragonTextLeaves = ArrayList<DragonTextView>()
${boxMembers('android-views')}  val dragonContainer: ViewGroup get() = dragonClipView ?: this
  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    dragonPaintBox(this, canvas, dragonShape)
  }
  /** PNT1-opacity-b: any layout or paint change of a box marks every group overlay's composite stale (the effects module). */
  override fun invalidate() {
    super.invalidate()
    dragonGroupsChanged()
    dragonOwnLayersInvalidated(this)
  }
  override fun dragonApplied(): List<Pair<String, DumpJson>> = dragonPaintApplied(this)
}

/**
 * One engine line of a text node, as Dragon places it: the line text and its glyph ids, each glyph's origin in device px from the
 * view's left (the engine's advances), the run's left and width in LU (1/64 device px) from the view's left, the line box top and
 * baseline in device px from the view's top, and the UTF-16 offsets of the line in the node's text. A truncated line (TXT2-f) also
 * carries its ellipsis glyphs and their origins, drawn in the ellipsis font's face (ellipsisFace, "" when it has none) at its instance
 * size in device px (0 when it has none).
 */
class DragonLineSpec(val text: String, val glyphs: IntArray, val xs: DoubleArray, val xLU: Double, val widthLU: Double, val top: Int, val baseline: Int, val start: Int, val end: Int, val ellipsisGlyphs: IntArray, val ellipsisXs: DoubleArray, val ellipsisSize: Double, val ellipsisFace: String, val sizes: DoubleArray = DoubleArray(0))

/** Device px added to every glyph x; 0 except in the glyph-offset-1 raster plant build (P5), which proves the pixel lane sees ink. */
const val DRAGON_GLYPH_PLANT_DEVICE_PX = 0.0
/** Device px added to every glyph baseline (down); 0 except in the glyph-offset-y-1 raster plant build (T093). */
const val DRAGON_GLYPH_PLANT_Y_DEVICE_PX = 0.0
/** 1 in the single-run-baseline plant build (INL1a): every line of a text view takes its first line's baseline offset. */
const val DRAGON_SINGLE_RUN_BASELINE_PLANT = 0.0

/**
 * A text node: Dragon owns the line breaks and places every glyph at the engine's advances (PM ruling, option ii); the platform only
 * rasterises, with Canvas.drawGlyphs (API 31, the Android floor). The text is exposed to accessibility one line at a time (P6b): a
 * virtual child per line, named as Chrome's InlineTextBox and framed on its fragment.
 */
class DragonTextView(ctx: Context, override val dragonId: String, override val dragonKind: String, override val dragonParent: String?) : View(ctx), DragonNodeView {
  val dragonFrame = IntArray(4)
  /** PNT1-opacity-d: a group's backdrop capture draws text painted before it, so a text change marks every overlay stale. */
  override fun invalidate() {
    super.invalidate()
    dragonGroupsChanged()
    dragonOwnLayersInvalidated(this)
  }
  val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.LINEAR_TEXT_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
  var dragonText = ""
    private set
  var dragonFamily = ""
    private set
  var dragonColor = DragonRGBA8(0, 0, 0, 255)
    private set
  var specs: List<DragonLineSpec> = emptyList()
    private set
  /** TXT-W: the synthetic oblique's shear (x per unit of height above the baseline), 0 for upright glyphs; Chrome's is Skia's skewX(-1/4). */
  var dragonGlyphShear = 0.0
  /** TXT-W: Skia's fake-bold (size, scale) keys and values when Chrome draws this text in synthetic bold, else null. */
  var dragonBoldKeys: DoubleArray? = null
    private set
  var dragonBoldValues: DoubleArray? = null
    private set
  /** TXT-FX: the -webkit-text-stroke width (css px) and opaque colour each line's glyphs are stroked in after the fill, else null. */
  var dragonStrokeWidth = 0.0
    private set
  var dragonStrokeColor: DragonRGBA8? = null
    private set
  private var scale = 1.0
  /** The bridge's font the glyphs are drawn in (a group's ink extent reads it, PNT1-opacity-b). */
  var font: android.graphics.fonts.Font? = null
    private set
  private var bridge: DragonBridge? = null
  /** The face id font is (the bridge's Ahem or a bundled real face, DragonBridge.font(face)). */
  var dragonFace = ""
    private set

  /** The text run from the program: text, font family and colour; the size comes from the engine at the device scale. */
  fun dragonSetText(text: String, family: String, color: DragonRGBA8) {
    dragonText = text
    dragonFamily = family
    dragonColor = color
  }

  /** P6b: each line's accessible name and its rect in device px from the view's top-left, from dragonSetAccessibleLines. */
  var dragonAccessibleNames: List<String> = emptyList()
    private set
  var dragonAccessibleRects: List<DoubleArray> = emptyList()
    private set
  /** The line holding accessibility focus, or -1. */
  private var dragonAccessibleFocus = -1
  /** The line under the hover pointer, or -1. */
  private var dragonAccessibleHover = -1

  /**
   * P6b: each line's name (its code points, with the collapsible space it hangs at the line's end, as Chrome's InlineTextBox names
   * it) and frame (its fragment, in device px from the view's top-left), each a virtual child of the view's node provider.
   */
  fun dragonSetAccessibleLines(names: List<String>, rects: List<DoubleArray>) {
    dragonAccessibleNames = names
    dragonAccessibleRects = rects
    dragonAccessibleFocus = -1
    dragonAccessibleHover = -1
    contentDescription = null
    importantForAccessibility = if (names.isEmpty()) View.IMPORTANT_FOR_ACCESSIBILITY_NO else View.IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  /**
   * P6b: the view as one element named with its text, for a leaf text-overflow truncates (for now): Chrome's InlineTextBoxes there
   * are its hidden full run, its painted part and the ellipsis, not lines, and its StaticText is the text.
   */
  fun dragonSetAccessibleWhole(text: String) {
    dragonSetAccessibleLines(emptyList(), emptyList())
    contentDescription = text
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  /** A line's frame on whole px, covering its fragment. */
  private fun dragonLineBounds(k: Int): Rect {
    val c = dragonCoveringPx(dragonAccessibleRects[k])
    return Rect(c[0], c[1], c[2], c[3])
  }

  /** The line at a point in px from the view's top-left, or -1. */
  private fun dragonLineAt(x: Float, y: Float): Int {
    for (k in dragonAccessibleRects.indices) {
      val r = dragonAccessibleRects[k]
      if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) return k
    }
    return -1
  }

  private fun dragonLineEvent(k: Int, type: Int) {
    val p = parent ?: return
    val ev = AccessibilityEvent(type)
    ev.packageName = context.packageName
    ev.className = "android.widget.TextView"
    ev.setSource(this, k)
    ev.text.add(dragonAccessibleNames[k])
    p.requestSendAccessibilityEvent(this, ev)
  }

  private val dragonLineProvider = object : AccessibilityNodeProvider() {
    override fun createAccessibilityNodeInfo(virtualViewId: Int): AccessibilityNodeInfo? {
      val host = this@DragonTextView
      if (virtualViewId == View.NO_ID) {
        val info = AccessibilityNodeInfo(host)
        host.onInitializeAccessibilityNodeInfo(info)
        for (k in dragonAccessibleNames.indices) info.addChild(host, k)
        return info
      }
      if (virtualViewId < 0 || virtualViewId >= dragonAccessibleNames.size) return null
      val info = AccessibilityNodeInfo(host, virtualViewId)
      info.setParent(host)
      info.packageName = host.context.packageName
      info.className = "android.widget.TextView"
      info.text = dragonAccessibleNames[virtualViewId]
      val b = dragonLineBounds(virtualViewId)
      @Suppress("DEPRECATION")
      info.setBoundsInParent(b)
      val at = IntArray(2)
      host.getLocationOnScreen(at)
      b.offset(at[0], at[1])
      info.setBoundsInScreen(b)
      info.isVisibleToUser = host.isShown
      info.isEnabled = true
      val focused = dragonAccessibleFocus == virtualViewId
      info.isAccessibilityFocused = focused
      info.addAction(if (focused) AccessibilityNodeInfo.AccessibilityAction.ACTION_CLEAR_ACCESSIBILITY_FOCUS else AccessibilityNodeInfo.AccessibilityAction.ACTION_ACCESSIBILITY_FOCUS)
      return info
    }

    override fun performAction(virtualViewId: Int, action: Int, arguments: Bundle?): Boolean {
      val host = this@DragonTextView
      if (virtualViewId == View.NO_ID) return host.performAccessibilityAction(action, arguments)
      if (virtualViewId < 0 || virtualViewId >= dragonAccessibleNames.size) return false
      when (action) {
        AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS -> {
          if (dragonAccessibleFocus == virtualViewId) return false
          val was = dragonAccessibleFocus
          dragonAccessibleFocus = virtualViewId
          if (was >= 0) dragonLineEvent(was, AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED)
          dragonLineEvent(virtualViewId, AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)
          return true
        }
        AccessibilityNodeInfo.ACTION_CLEAR_ACCESSIBILITY_FOCUS -> {
          if (dragonAccessibleFocus != virtualViewId) return false
          dragonAccessibleFocus = -1
          dragonLineEvent(virtualViewId, AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED)
          return true
        }
      }
      return false
    }
  }

  override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider? = if (dragonAccessibleNames.isEmpty()) null else dragonLineProvider

  /**
   * Explore by touch: a hover entering a line announces it, and leaving it (for another line, off the lines or out of the view)
   * exits it, entering the new line first as ExploreByTouchHelper does.
   */
  override fun dispatchHoverEvent(event: MotionEvent): Boolean {
    if (dragonAccessibleNames.isEmpty()) return super.dispatchHoverEvent(event)
    val k = if (event.action == MotionEvent.ACTION_HOVER_EXIT) -1 else dragonLineAt(event.x, event.y)
    if (k != dragonAccessibleHover) {
      val was = dragonAccessibleHover
      dragonAccessibleHover = k
      if (k >= 0) dragonLineEvent(k, AccessibilityEvent.TYPE_VIEW_HOVER_ENTER)
      if (was >= 0) dragonLineEvent(was, AccessibilityEvent.TYPE_VIEW_HOVER_EXIT)
    }
    return k >= 0 || super.dispatchHoverEvent(event)
  }

  /** The synthetic oblique from the program: every glyph is sheared about its baseline origin; advances are the upright face's. */
  fun dragonSetGlyphShear(shear: Double) {
    dragonGlyphShear = shear
    invalidate()
  }

  /** The synthetic bold from the program: every glyph outline is stroked and filled; advances are the face's. */
  fun dragonSetSyntheticBold(keys: DoubleArray, values: DoubleArray) {
    dragonBoldKeys = keys
    dragonBoldValues = values
    dragonBoldPaints.clear()
    invalidate()
  }

  /** The text stroke from the program: after each line's fill, its glyphs are drawn again stroked with a miter join (limit 4). */
  fun dragonSetTextStroke(width: Double, color: DragonRGBA8) {
    dragonStrokeWidth = width
    dragonStrokeColor = color
    invalidate()
  }

  /** The stroke pass's paint at a run's paint: Chrome's stroke flags (GraphicsContext::DrawTextPasses), width in device px. */
  private fun dragonStrokePaint(p: Paint): Paint? {
    val c = dragonStrokeColor ?: return null
    return Paint(p).apply {
      style = Paint.Style.STROKE
      strokeWidth = (dragonStrokeWidth * scale).toFloat()
      strokeJoin = Paint.Join.MITER
      strokeMiter = 4f
      color = dragonArgb(c)
    }
  }

  /** Skia's fake-bold stroke width in device px at a text size in device px (SkFloatInterpFunc, then size * scale, in Float); 0 when upright. */
  fun dragonBoldStroke(size: Float): Float {
    val k = dragonBoldKeys ?: return 0f
    val v = dragonBoldValues ?: return 0f
    if (k.size != 2 || v.size != 2) return 0f
    val k0 = k[0].toFloat()
    val k1 = k[1].toFloat()
    val v0 = v[0].toFloat()
    val v1 = v[1].toFloat()
    val f = if (size <= k0) v0 else if (size > k1) v1 else { val t: Float = (size - k0) / (k1 - k0); val d: Float = (v1 - v0) * t; v0 + d }
    return size * f
  }

  /** The fake-bold paints made so far, by text size, so a frame draws without allocating one per run. */
  private val dragonBoldPaints = HashMap<Float, Paint>()

  /** The paint a run is drawn with: a fake-bold run strokes and fills its outlines as one path with a miter join, as Skia's fake bold. */
  private fun dragonRunPaint(p: Paint): Paint {
    val w = dragonBoldStroke(p.textSize)
    if (w <= 0f) return p
    val cached = dragonBoldPaints[p.textSize]
    if (cached != null && cached.color == p.color && cached.typeface == p.typeface) return cached
    val made = Paint(p).apply {
      style = Paint.Style.FILL_AND_STROKE
      strokeWidth = w
      strokeJoin = Paint.Join.MITER
      strokeMiter = 4f
    }
    dragonBoldPaints[p.textSize] = made
    return made
  }

  /** The engine's data at the device scale: the face id, the instance text size and the placed lines. */
  fun dragonConfigure(bridge: DragonBridge, face: String, textSize: Float, lines: List<DragonLineSpec>, deviceScale: Double) {
    specs = lines
    scale = deviceScale
    this.bridge = bridge
    dragonFace = face
    font = bridge.font(face)
    paint.typeface = bridge.typeface(face)
    paint.textSize = textSize
    paint.color = dragonArgb(dragonColor)
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    val f = font ?: return
    for (l in specs) {
      val y = (l.baseline + DRAGON_GLYPH_PLANT_Y_DEVICE_PX).toFloat()
      fun draw(glyphs: IntArray, xs: DoubleArray, p: Paint, face: android.graphics.fonts.Font) {
        if (glyphs.isEmpty()) return
        val positions = FloatArray(2 * glyphs.size)
        for (k in glyphs.indices) {
          positions[2 * k] = (xs[k] + DRAGON_GLYPH_PLANT_DEVICE_PX).toFloat()
          positions[2 * k + 1] = 0f
        }
        // The origin is on the baseline (y down), so the shear moves only the outlines: x - shear * y, Skia's skewX(-shear).
        canvas.save()
        canvas.translate(0f, y)
        if (dragonGlyphShear != 0.0) canvas.skew((-dragonGlyphShear).toFloat(), 0f)
        canvas.drawGlyphs(glyphs, 0, positions, 0, glyphs.size, face, dragonRunPaint(p))
        val stroke = dragonStrokePaint(p)
        if (stroke != null) canvas.drawGlyphs(glyphs, 0, positions, 0, glyphs.size, face, stroke)
        canvas.restore()
      }
      // Small caps (font-variant-caps): each run of glyphs at one instance size (0 for the view's) is drawn at that text size; the
      // compiler refuses an ellipsis with it.
      if (l.sizes.isNotEmpty()) {
        var k = 0
        while (k < l.glyphs.size) {
          var e = k + 1
          while (e < l.glyphs.size && l.sizes[e] == l.sizes[k]) e++
          draw(l.glyphs.copyOfRange(k, e), l.xs.copyOfRange(k, e), if (l.sizes[k] == 0.0) paint else TextPaint(paint).apply { textSize = l.sizes[k].toFloat() }, f)
          k = e
        }
        continue
      }
      draw(l.glyphs, l.xs, paint, f)
      // The ellipsis is in its line's font, whose face can differ from this text's (truncate.ts).
      val b = bridge
      if (l.ellipsisGlyphs.isNotEmpty()) draw(l.ellipsisGlyphs, l.ellipsisXs, TextPaint(paint).apply { textSize = l.ellipsisSize.toFloat() }, if (l.ellipsisFace == dragonFace || b == null) f else b.font(l.ellipsisFace))
    }
  }

  override fun dragonApplied(): List<Pair<String, DumpJson>> {
    val face = paint.typeface
    return listOf(
      Pair("textPaint.typeface", if (face != null && face === DragonBridge.shared(context).typefaceOrNull(dragonFamily)) DumpJson.Obj(listOf(Pair("typeface", DumpJson.Str("dragon:" + dragonFamily)), Pair("textSize", DumpJson.Num(paint.textSize.toDouble())))) else DumpJson.Null),
      Pair("textPaint.color", dragonColorJson(paint.color)),
    ) + (if (dragonGlyphShear != 0.0) listOf(Pair("glyphShear", DumpJson.Num(dragonGlyphShear))) else emptyList()) + (if (dragonBoldKeys != null && dragonBoldValues != null) listOf(Pair("syntheticBold", DumpJson.Obj(listOf(Pair("keys", DumpJson.Arr(dragonBoldKeys!!.map { DumpJson.Num(it) })), Pair("values", DumpJson.Arr(dragonBoldValues!!.map { DumpJson.Num(it) })))))) else emptyList()) + (dragonStrokeColor?.let { listOf(Pair("textStroke", DumpJson.Obj(listOf(Pair("deviceWidth", DumpJson.Num(dragonStrokePaint(paint)!!.strokeWidth.toDouble())), Pair("color", dragonRGBAJson(it)))))) } ?: emptyList())
  }
}
`;

const KOTLIN_BRIDGE = String.raw`package dev.dragon.views

import android.content.Context
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.fonts.FontFamily
import dev.dragon.dump.DumpJsonWriter
import dev.dragon.layout.AhemRuleFaults
import dev.dragon.layout.FontData
import dev.dragon.layout.GlyphShaper
import dev.dragon.layout.JsStringMap
import dev.dragon.layout.TextMeasurer
import dev.dragon.layout.platform_deviceShapedMeasurer
import dev.dragon.layout.text_AHEM_FACE_ID
import dev.dragon.layout.text_coveredCodePoints
import dev.dragon.layout.text_fontDataMeasurer
import java.security.MessageDigest

/** The asset directory of the real faces (TXT1a-2 phase R), each named by the sha256 of its bytes: <hex>.ttf, face id sha256:<hex>. */
const val DRAGON_FACE_DIRECTORY = "dragon-faces"

/**
 * A bundled real face: its FontData read from its own tables as the host reads them (text-shaper-host.ts fontDataOf; the shaped
 * measurer reads no per-code-point advances), the drawGlyphs font and its typeface under the Dragon id dragon:<face id>.
 */
class DragonFace(val id: String, val data: FontData, val font: Font, val typeface: Typeface)

/**
 * Loads a bundled real face. Its bytes must hash to its name (T056 R8), it must be one static TrueType face, map x and 0, and have
 * OS/2 version 2 or later (sCapHeight), as the host's FontData requires; anything else stops the run.
 */
fun dragonLoadFace(ctx: Context, file: String): DragonFace {
  val path = DRAGON_FACE_DIRECTORY + "/" + file
  check(file.endsWith(".ttf")) { "dragon bridge: " + path + " is not a .ttf face" }
  val hex = file.removeSuffix(".ttf")
  val bytes = ctx.assets.open(path).use { it.readBytes() }
  val sha = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { String.format("%02x", it.toInt() and 0xff) }
  check(sha == hex) { "dragon bridge: " + path + " has sha256 " + sha + ", not the one it is named by" }
  val font = Font.Builder(ctx.assets, path).build()
  val buffer = font.buffer
  val raw = ByteArray(buffer.remaining())
  buffer.duplicate().get(raw)
  check(raw.contentEquals(bytes)) { "dragon bridge: the Font built from " + path + " holds other bytes" }
  // A variable face is refused natively (T056 R8); Dragon draws only static faces.
  check(!dragonHasSfntTable(raw, "fvar")) { "dragon bridge: " + path + " is a variable face" }
  val head = dragonSfntTable(raw, "head")
  val hhea = dragonSfntTable(raw, "hhea")
  val cmap = dragonSfntTable(raw, "cmap")
  val hmtx = dragonSfntTable(raw, "hmtx")
  val os2 = dragonSfntTable(raw, "OS/2")
  check(dragonU16(os2, 0) >= 2.0) { "dragon bridge: " + path + " has OS/2 version " + dragonU16(os2, 0) + ", which has no sCapHeight" }
  check(dragonGlyph(cmap, 0x78) != 0 && dragonGlyph(cmap, 0x30) != 0) { "dragon bridge: " + path + " maps no glyph to x or 0" }
  val header = dragonFontHeader(head, hhea)
  val units = dragonMetricUnits(head, hhea, hmtx, cmap, os2, dragonSfntTable(raw, "loca"), dragonSfntTable(raw, "glyf"))
  val ellipsis = dragonGlyph(cmap, 0x2026)
  val data = dragonFontData(header[0], header[1], header[2], header[3], emptyList(), units[0], units[1], units[2], if (ellipsis == 0) -1.0 else dragonAdvance(hhea, hmtx, ellipsis))
  return DragonFace("sha256:" + hex, data, font, Typeface.CustomFallbackBuilder(FontFamily.Builder(font).build()).build())
}

/**
 * The measurer bridge (R4): raw data read from the bundled Ahem's tables in the android.graphics.fonts.Font buffer (head, hhea, cmap, hmtx), fed to the
 * translated measurer with the darwin-arm64 platform rules. It never uses the platform's rounded line metrics. With a host HarfBuzz
 * (shaper) the measurer is the translated shaped measurer over Ahem and every bundled real face (faces), and text views draw its
 * glyphs; without one, the font-data measurer and cmap and hmtx (Ahem only).
 */
class DragonBridge private constructor(ctx: Context) {
  val fontSha256: String
  val data: FontData
  val selfCheck: List<String>
  private val layoutShaper: GlyphShaper?
  private val fontDataMeasurer: TextMeasurer
  /** The bundled real faces by face id (sha256:<hex>), from the APK's dragon-faces assets. */
  val faces: Map<String, DragonFace>
  /** The measurer of one layout. Shaped, a fresh one per read: its shaped items are cached per layout, as the host's are. */
  val measurer: TextMeasurer
    get() {
      val s = layoutShaper ?: return fontDataMeasurer
      return platform_deviceShapedMeasurer(JsStringMap(listOf(Pair(text_AHEM_FACE_ID, data)) + faces.keys.sorted().map { Pair(it, faces.getValue(it).data) }), s)
    }
  /** Whether measurer shapes with the host's HarfBuzz, so a text view draws the shaped glyph ids (shaping_pieceGlyphs). */
  val shaped: Boolean
    get() = layoutShaper != null
  /** The Ahem typeface under the Dragon id dragon:Ahem, and its Font (the drawGlyphs font). */
  val typeface: Typeface
  val font: Font
  private val cmapTable: ByteArray
  private val hheaTable: ByteArray
  private val hmtxTable: ByteArray
  init {
    val bytes = ctx.assets.open("fonts/Ahem.ttf").use { it.readBytes() }
    fontSha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { String.format("%02x", it.toInt() and 0xff) }
    font = Font.Builder(ctx.assets, "fonts/Ahem.ttf").build()
    val buffer = font.buffer
    val raw = ByteArray(buffer.remaining())
    buffer.duplicate().get(raw)
    val header = dragonFontHeader(dragonSfntTable(raw, "head"), dragonSfntTable(raw, "hhea"))
    typeface = Typeface.CustomFallbackBuilder(FontFamily.Builder(font).build()).build()
    // Advances in font units: the font at textSize = unitsPerEm advances each glyph by its units.
    // Advances in integer font units from the font's own cmap and hmtx (PM ruling, option a): the units Chrome's HarfBuzz scales
    // by size / unitsPerEm. Paint.getRunAdvance is only an evidence probe (record()).
    val cmap = dragonSfntTable(raw, "cmap")
    val hmtx = dragonSfntTable(raw, "hmtx")
    val hhea = dragonSfntTable(raw, "hhea")
    cmapTable = cmap
    hheaTable = hhea
    hmtxTable = hmtx
    val advances = ArrayList<Double>()
    for (cp in text_coveredCodePoints()) {
      val gid = dragonGlyph(cmap, cp.toInt())
      advances.add(if (gid == 0) -1.0 else dragonAdvance(hhea, hmtx, gid))
    }
    val units = dragonMetricUnits(dragonSfntTable(raw, "head"), hhea, hmtx, cmap, dragonSfntTable(raw, "OS/2"), dragonSfntTable(raw, "loca"), dragonSfntTable(raw, "glyf"))
    // The ellipsis text-overflow draws (U+2026), measured only when the font maps it.
    val ellipsis = dragonGlyph(cmap, 0x2026)
    data = dragonFontData(header[0], header[1], header[2], header[3], advances, units[0], units[1], units[2], if (ellipsis == 0) -1.0 else dragonAdvance(hhea, hmtx, ellipsis))
    selfCheck = dragonSelfCheck(data)
    layoutShaper = shaper
    fontDataMeasurer = text_fontDataMeasurer(data, AhemRuleFaults(false, false))
    val loaded = HashMap<String, DragonFace>()
    for (file in (ctx.assets.list(DRAGON_FACE_DIRECTORY) ?: emptyArray()).sorted()) {
      val f = dragonLoadFace(ctx, file)
      loaded[f.id] = f
    }
    faces = loaded
  }
  /** The face's FontData, as the measurer reads it; null for a face the app does not bundle. */
  fun faceData(face: String): FontData? = if (face == text_AHEM_FACE_ID) data else faces[face]?.data
  /** The drawGlyphs font of a face Dragon draws (Ahem or a bundled real face). */
  fun font(face: String): Font = if (face == text_AHEM_FACE_ID) font else faces[face]?.font ?: throw IllegalStateException("dragon bridge: no bundled face " + face)
  /** The typeface of a face Dragon draws (Ahem or a bundled real face). */
  fun typeface(face: String): Typeface = typefaceOrNull(face) ?: throw IllegalStateException("dragon bridge: no bundled face " + face)
  /** The typeface of a face Dragon draws; null for any other face. */
  fun typefaceOrNull(face: String): Typeface? = if (face == text_AHEM_FACE_ID) typeface else faces[face]?.typeface
  /** The glyph id of a code point (cmap); 0 when the font does not map it. */
  fun glyph(cp: Int): Int = dragonGlyph(cmapTable, cp)
  /** A glyph's advance in font units (hmtx). */
  fun advanceUnits(gid: Int): Double = dragonAdvance(hheaTable, hmtxTable, gid)
  /** The self-check record written beside the dumps. */
  fun record(platform: String): String {
    val w = DumpJsonWriter()
    w.beginObject()
    w.key("platform"); w.string(platform, true, "bridge.platform")
    w.key("ruleKey"); w.string("darwin-arm64", true, "bridge.ruleKey")
    w.key("postScriptName"); w.string("dragon:Ahem", true, "bridge.postScriptName")
    w.key("fontSha256"); w.string(fontSha256, true, "bridge.fontSha256")
    w.key("unitsPerEm"); w.number(data.unitsPerEm, "bridge.unitsPerEm")
    w.key("ascent"); w.number(data.ascent, "bridge.ascent")
    w.key("descent"); w.number(data.descent, "bridge.descent")
    w.key("lineGap"); w.number(data.lineGap, "bridge.lineGap")
    w.key("advances"); w.array(data.advances, null, "bridge.advances") { x -> w.number(x, "bridge.advances[]") }
    w.key("probe"); w.array(PROBE_SIZES, null, "bridge.probe") { size ->
      // Evidence only, never an input: the run advance of U+0058 at other text sizes, in font units.
      val p = Paint(Paint.LINEAR_TEXT_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
      p.typeface = typeface
      p.textSize = size.toFloat()
      w.beginObject()
      w.key("textSize"); w.number(size, "bridge.probe.textSize")
      w.key("advanceUnits"); w.number(p.getRunAdvance("X", 0, 1, 0, 1, false, 1).toDouble() * data.unitsPerEm / size, "bridge.probe.advanceUnits")
      w.endObject()
    }
    w.key("selfCheck"); w.string(if (selfCheck.isEmpty()) "pass" else "fail", true, "bridge.selfCheck")
    w.key("mismatches"); w.array(selfCheck, null, "bridge.mismatches") { x -> w.string(x, true, "bridge.mismatches[]") }
    w.endObject()
    return w.text.toString()
  }
  companion object {
    /** Text sizes of the evidence-only advance probe written beside the self-check. */
    val PROBE_SIZES = listOf(10.0, 26.25, 100.0, 256.0, 257.0, 512.0, 1000.0, 2048.0)
    /** The host's HarfBuzz (T056 R1), set before the bridge is first used; the bridge reads it once. */
    @Volatile var shaper: GlyphShaper? = null
    @Volatile private var instance: DragonBridge? = null
    fun shared(ctx: Context): DragonBridge = instance ?: synchronized(this) { instance ?: DragonBridge(ctx.applicationContext).also { instance = it } }
  }
}
`;

const KOTLIN_TREE = String.raw`package dev.dragon.views

import android.content.Context
import android.view.ViewGroup
import dev.dragon.dump.Dump
import dev.dragon.dump.DumpCase
import dev.dragon.dump.DumpCaseViewport
import dev.dragon.dump.DumpDevice
import dev.dragon.dump.DumpEnvironment
import dev.dragon.dump.DumpNodes
import dev.dragon.dump.DumpNodesDeviceEdges
import dev.dragon.dump.DumpNodesFrame
import dev.dragon.dump.DumpNodesLines
import dev.dragon.dump.DumpNodesLinesDeviceEdges
import dev.dragon.dump.DumpNodesLinesFrame
import dev.dragon.dump.DumpPixels
import dev.dragon.dump.DumpPixelsSamples
import dev.dragon.dump.DumpTiming
import dev.dragon.layout.Ctx
import dev.dragon.layout.ControlBox
import dev.dragon.layout.Ifc
import dev.dragon.layout.JsArray
import dev.dragon.layout.JsObjectMap
import dev.dragon.layout.LayoutBox
import dev.dragon.layout.LayoutInput
import dev.dragon.layout.LayoutRect
import dev.dragon.layout.LayoutResult_ok
import dev.dragon.layout.LayoutStyle
import dev.dragon.layout.ListMarker
import dev.dragon.layout.MenuListArrow
import dev.dragon.layout.SafeAreaInsets
import dev.dragon.layout.TitlebarArea
import dev.dragon.layout.ObjectRect
import dev.dragon.layout.PieceGlyphs_okFalse
import dev.dragon.layout.PieceGlyphs_okTrue
import dev.dragon.layout.PixelRect
import dev.dragon.layout.ReplacedLeaf
import dev.dragon.layout.paintMarker_markerSymbolPaint
import dev.dragon.layout.paintMenulist_menuListArrows
import dev.dragon.layout.paint_replacedPaint
import dev.dragon.layout.paint_runtimeImagePaint
import dev.dragon.layout.replaced_naturalSizingOf
import dev.dragon.layout.TextFont
import dev.dragon.layout.TextLeaf
import dev.dragon.layout.TextMeasurer
import dev.dragon.layout.block_NO_ENGINE_FAULTS
import dev.dragon.layout.block_newCtx
import dev.dragon.layout.box_resolveBorder
import dev.dragon.layout.box_resolvePadding
import dev.dragon.layout.controls_controlAsBox
import dev.dragon.layout.InlineBox
import dev.dragon.layout.LineBreak
import dev.dragon.layout.U_InlineBox_LineBreak_TextLeaf
import dev.dragon.layout.inline_boxLineRects
import dev.dragon.layout.inline_buildIfc
import dev.dragon.layout.inline_fontMetricsOf
import dev.dragon.layout.inline_fontOf
import dev.dragon.layout.inline_leafFontOf
import dev.dragon.layout.inline_placeIfcLines
import dev.dragon.layout.grid_NO_GRID_FAULTS
import dev.dragon.layout.layout_absoluteRects
import dev.dragon.layout.layout_layout
import dev.dragon.layout.layout_resolvedInput
import dev.dragon.layout.lineClamp_clampedInput
import dev.dragon.layout.overflow_scrollRanges
import dev.dragon.layout.ScrollRangesResult_ok
import dev.dragon.layout.ScrollRangesResult_refused
import dev.dragon.layout.shaping_pieceGlyphs
import dev.dragon.layout.snap_snapEdges
import dev.dragon.layout.text_letterSpacingAfter
import dev.dragon.layout.text_smallCapsCodePoint
import dev.dragon.layout.text_smallCapsFontSize
import dev.dragon.layout.text_wordSpacingAfter
import dev.dragon.layout.units_LU_PER_PX
import dev.dragon.layout.units_fromCssPx
import dev.dragon.layout.units_platformFontSize
import dev.dragon.layout.units_snapEdge
import dev.dragon.layout.units_textRunLayoutUnit

/** One compiled case in the app: its identity, the engine input as typed constructor calls, and the view-building function. */
class DragonCase(
  val id: String,
  val fixture: String,
  val direction: String,
  val compilerDigest: String,
  val viewportWidth: Double,
  val viewportHeight: Double,
  val expectedDigests: Map<Double, String>,
  val input: (Double) -> LayoutInput,
  val build: (DragonTree) -> Unit,
) {
  /** The digest of the expected dump at a device scale; an unknown scale fails loudly. */
  fun expectedDigest(scale: Double): String = expectedDigests[scale] ?: throw IllegalStateException("dragon: case " + id + " has no expected dump at scale " + scale + " (known: " + expectedDigests.keys.sorted() + ")")
}

/**
 * css-env-1 env(safe-area-inset-*) on Android: how far the window's system bars and display cutout reach into container's content
 * box (its bounds less padding, where the tree's root view goes), side by side, in CSS px (device px / scale). A container laid out
 * inside the insets, or not attached yet, reads 0 on every side, as a page without viewport-fit=cover does (P7).
 */
fun dragonSafeArea(container: android.view.View, scale: Double): SafeAreaInsets {
  val wi = container.rootWindowInsets ?: return SafeAreaInsets(0.0, 0.0, 0.0, 0.0)
  val bars = wi.getInsets(android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.displayCutout())
  val at = IntArray(2)
  container.getLocationInWindow(at)
  val window = container.rootView
  val left = at[0] + container.paddingLeft
  val top = at[1] + container.paddingTop
  val right = at[0] + container.width - container.paddingRight
  val bottom = at[1] + container.height - container.paddingBottom
  fun css(px: Int): Double = maxOf(0, px) / scale
  // Each side's unsafe band is the window's own edge strip: a container reaching past the window's edge (a mount's media root
  // larger than the stage) is not under a bar there.
  return SafeAreaInsets(css(minOf(bars.top, bottom) - maxOf(top, 0)), css(minOf(right, window.width) - maxOf(left, window.width - bars.right)), css(minOf(bottom, window.height) - maxOf(top, window.height - bars.bottom)), css(minOf(bars.left, right) - maxOf(left, 0)))
}

/** css-env-1: input with its safe-area insets replaced by a mount's measured ones. */
fun dragonWithSafeArea(input: LayoutInput, s: SafeAreaInsets): LayoutInput =
  LayoutInput(input.viewport, input.devicePixelRatio, input.viewportUnits, s, input.titlebarArea, input.rootFontSize, input.root)

/** css-env-1: whether two inset sets are equal side by side. */
fun dragonSameInsets(a: SafeAreaInsets, b: SafeAreaInsets): Boolean = a.top == b.top && a.right == b.right && a.bottom == b.bottom && a.left == b.left

/** env(titlebar-area-*): input with the host's titlebar area, or none (null), where each name takes its fallback. */
fun dragonWithTitlebarArea(input: LayoutInput, t: TitlebarArea?): LayoutInput =
  LayoutInput(input.viewport, input.devicePixelRatio, input.viewportUnits, input.safeArea, t, input.rootFontSize, input.root)

/** env(titlebar-area-*): whether two titlebar areas are equal, none equal to none only. */
fun dragonSameTitlebarArea(a: TitlebarArea?, b: TitlebarArea?): Boolean =
  if (a == null || b == null) a == null && b == null else a.x == b.x && a.y == b.y && a.width == b.width && a.height == b.height

/**
 * css-env-1: an empty, zero-size view in a mount's stage that calls onChange (posted, never inside a dispatch) whenever the stage's
 * safe-area insets may have changed: attach, new window insets (rotation, status bar, multi-window) or any layout of the window. The
 * mount then measures the stage again (dragonSafeArea) and re-renders when the insets differ. A mount that is gone takes the probe
 * off the stage on the next call.
 */
class DragonSafeAreaProbe<M : Any>(stage: ViewGroup, mount: M, private val onChange: (M) -> Unit) : android.view.View(stage.context) {
  private val mount = java.lang.ref.WeakReference(mount)
  private val check = Runnable {
    val m = this.mount.get()
    if (m == null) (parent as? ViewGroup)?.removeView(this) else onChange(m)
  }
  private val layoutListener = android.view.ViewTreeObserver.OnGlobalLayoutListener { post(check) }

  init {
    importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
    stage.addView(this, 0, ViewGroup.LayoutParams(0, 0))
  }

  override fun onApplyWindowInsets(insets: android.view.WindowInsets): android.view.WindowInsets {
    post(check)
    return super.onApplyWindowInsets(insets)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnGlobalLayoutListener(layoutListener)
    post(check)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnGlobalLayoutListener(layoutListener)
    removeCallbacks(check)
    super.onDetachedFromWindow()
  }
}

/**
 * The native tree of one case: builds the views, applies the translated engine's snapped frames at the device scale through
 * View.layout ints from dragonCheckedInt, and reads the dump back from the live tree.
 */
class DragonTree(val context: Context) {
  val root = DragonRootView(context)
  private val views = HashMap<String, DragonNodeView>()
  private val order = ArrayList<String>()
  private val parents = HashMap<String, String?>()
  /** Per text view: the ascent, the descent, then each line's half-leading (its content top below the line top; INL1a). */
  private val textMetrics = HashMap<String, DoubleArray>()
  private val hosts = HashMap<String, String>()
  private val companions = HashMap<String, ArrayList<android.view.View>>()
  /**
   * css-env-1 env(safe-area-inset-*): the root view's insets in CSS px, measured from its container (dragonSafeArea) by a host
   * before apply, which then replace the case input's own; null keeps the input's (a mount's machine puts its insets there).
   */
  var safeArea: SafeAreaInsets? = null
  /**
   * env(titlebar-area-*): the host's titlebar area in CSS px from the root view's top left (beside the window controls), which
   * replaces the case input's; null keeps the input's (none unless a mount's machine put one there).
   */
  var titlebarArea: TitlebarArea? = null
  /** D3: whether the root scroller has a scroll range after the last layout, so Chrome composites its sticky boxes. */
  var rootScrolls = false
    private set

  /**
   * Hosting (PNT1): node id's view is added to host's container instead of its DOM parent's; frames stay absolute from the
   * engine and the dump stays in DOM terms.
   */
  fun host(id: String, host: String) { hosts[id] = host }
  /** A companion view placed directly beneath node id in the same host, with the node's frame (outer shadows, PNT1). */
  fun companion(id: String, view: android.view.View) { companions.getOrPut(id) { ArrayList() }.add(view) }
  /** A built node's view, for the runtime writers (RT-1, RT-2, RT-11). */
  fun node(id: String): DragonNodeView? = views[id]
  /** A laid-out box's parent in the engine's box tree (its DOM parent, display: contents aside), wherever it is hosted. */
  fun layoutParent(id: String): String? = parents[id]

  /** REPL-r1: a runtimeSrc img of the last layout: its zoomed leaf, its content box in absolute LU and its snapped edges. */
  private class RuntimeLeaf(val leaf: ReplacedLeaf, val content: ObjectRect, val edges: DoubleArray, val scale: Double)
  private val runtimeLeaves = HashMap<String, RuntimeLeaf>()
  /** REPL-r1: the imgs of the last layout whose src the app sets at run time. */
  val runtimeImageIds: List<String> get() = runtimeLeaves.keys.sorted()

  /**
   * REPL-r1: the image the app loaded for the img id whose src it sets at run time, decoded as ARGB_8888 sRGB with its EXIF orientation
   * applied, or null when the img has no src. It is drawn into the engine's destination rect for its pixel size (paint.ts
   * runtimeImagePaint) with no relayout: the layout never read the image. The image stays until the next call.
   */
  fun setRuntimeImage(id: String, image: android.graphics.Bitmap?) {
    val bv = views[id] as? DragonBoxView
    val r = runtimeLeaves[id]
    if (bv == null || r == null) throw IllegalStateException("dragon: " + id + " is not a laid-out img whose src is set at run time")
    val n = if (image == null) doubleArrayOf(0.0, 0.0) else doubleArrayOf(image.width.toDouble(), image.height.toDouble())
    bv.dragonShowRuntimeImage(image, n[0], n[1], image == null)
    placeRuntimeImage(bv, r.leaf, r.content, r.edges, r.scale)
  }

  private fun placeRuntimeImage(bv: DragonBoxView, leaf: ReplacedLeaf, content: ObjectRect, e: DoubleArray, scale: Double) {
    val p = paint_runtimeImagePaint(leaf, content, bv.dragonImageNatural[0], bv.dragonImageNatural[1], scale)
    fun rel(q: PixelRect): DoubleArray = doubleArrayOf(q.x - e[0], q.y - e[1], q.width, q.height)
    bv.dragonReplacedContent = rel(p.content)
    bv.dragonReplacedDest = rel(p.dest)
    bv.dragonReplacedDrawn = p.drawn?.let { rel(it) }
    bv.invalidate()
  }

  /** Each inline box's fragments (INL1a): left, top, right, bottom relative to the box's snapped edges, and the baseline from the top. */
  private val inlineLines = HashMap<String, List<DoubleArray>>()

  fun boxNode(id: String, parent: String?, kind: String): DragonBoxView {
    val v = DragonBoxView(context, id, kind, parent)
    views[id] = v
    return v
  }
  fun textNode(id: String, parent: String?, kind: String): DragonTextView {
    val v = DragonTextView(context, id, kind, parent)
    views[id] = v
    // Visibility (T150a): the run follows its element, through an anonymous box, which inherits the element's value.
    var owner = parent?.let { views[it] as? DragonBoxView }
    if (owner != null && owner.dragonKind == "anonymous") owner = owner.dragonParent?.let { views[it] as? DragonBoxView }
    if (owner == null) throw IllegalStateException("dragon: text " + id + " has no built box " + parent + " to take its visibility from")
    owner.dragonTextLeaves.add(v)
    v.visibility = if (owner.dragonVisible) android.view.View.VISIBLE else android.view.View.INVISIBLE
    return v
  }

  private fun isLine(r: LayoutRect): Boolean {
    val p = r.parent ?: return false
    return r.id.startsWith(p + ":line")
  }

  private fun setFrame(f: IntArray, l: Double, t: Double, r: Double, b: Double, what: String) = dragonSetFrame(f, l, t, r, b, what)

  /** Runs the translated engine at the device scale, snaps with the translated snapEdges and stores every frame in device px. */
  fun apply(given: LayoutInput, measurer: TextMeasurer, scale: Double, bridge: DragonBridge) {
    val insets = safeArea?.let { dragonWithSafeArea(given, it) } ?: given
    val input = titlebarArea?.let { dragonWithTitlebarArea(insets, it) } ?: insets
    val result = layout_layout(input, measurer)
    val refused = result as? dev.dragon.layout.LayoutResult_unsupported
    if (refused != null) throw IllegalStateException("dragon: the engine refused the case: " + refused.unsupported.code + " at " + refused.unsupported.nodeId + ": " + refused.unsupported.detail)
    val ok = result as? LayoutResult_ok ?: throw IllegalStateException("dragon: the engine gave no result")
    val boxes = ok.boxes
    val snapped = snap_snapEdges(ok.boxes)
    val abs = layout_absoluteRects(ok.boxes)
    // FORM-b: each menulist-button select's drop-down arrow in absolute device px, from the translated paint-menulist.ts menuListArrows.
    val arrows = HashMap<String, MenuListArrow>()
    for (a in paintMenulist_menuListArrows(input, ok.boxes, measurer)) arrows[a.id] = a.arrow
    // TXT2-g: each line-clamp container's children as the layout clamped them, so a child's lines are placed as the layout did.
    val zoomed = lineClamp_clampedInput(layout_resolvedInput(input, measurer, block_NO_ENGINE_FAULTS), ok.boxes, measurer)
    val zBoxes = HashMap<String, LayoutBox>()
    val zStyles = HashMap<String, LayoutStyle>()
    val zLeaves = ArrayList<ReplacedLeaf>()
    val zParent = HashMap<String, String>()
    // GEN-c: each list item's zoomed marker, by its rect id.
    val zMarkers = HashMap<String, ListMarker>()
    // GEN-c: each text marker, by its text fragment's id (marker.ts markerTextId).
    val zMarkerTexts = HashMap<String, ListMarker>()
    // A text leaf's, inline box's or <br>'s container is the block container of its inline formatting context, through any
    // inline boxes.
    val inlineIds = HashSet<String>()
    fun walkInline(c: U_InlineBox_LineBreak_TextLeaf, container: String) {
      if (c is TextLeaf) zParent[c.id] = container
      else if (c is InlineBox) {
        inlineIds.add(c.id)
        zParent[c.id] = container
        for (k in c.children) walkInline(k, container)
      } else if (c is LineBreak) inlineIds.add(c.id)
    }
    fun walk(b: LayoutBox) {
      zBoxes[b.id] = b
      zStyles[b.id] = b.style
      val m = b.marker
      if (m != null) {
        zMarkers[m.id] = m
        if (m.kind == "text") zMarkerTexts[m.id + ":text0"] = m
      }
      for (c in b.children) {
        if (c is LayoutBox) { zParent[c.id] = b.id; walk(c) } else if (c is TextLeaf) zParent[c.id] = b.id
        else if (c is ControlBox) { zParent[c.id] = b.id; walk(controls_controlAsBox(c)) }
        else if (c is ReplacedLeaf) { zParent[c.id] = b.id; zStyles[c.id] = c.style; zLeaves.add(c) }
        else if (c is InlineBox) walkInline(c, b.id)
        else if (c is LineBreak) walkInline(c, b.id)
      }
    }
    walk(zoomed.root)
    // OVFL-B: each scroll container's offset range in device px, from the translated engine, for the scroll module's hook.
    val scrollRanges = HashMap<String, IntArray>()
    val sr = overflow_scrollRanges(input, measurer)
    val srNo = sr as? ScrollRangesResult_refused
    if (srNo != null) throw IllegalStateException("dragon: the engine refused the scroll ranges at " + srNo.nodeId + ": " + srNo.detail)
    val srOk = sr as? ScrollRangesResult_ok ?: throw IllegalStateException("dragon: the engine gave no scroll ranges")
    for (g in srOk.ranges) scrollRanges[g.id] = intArrayOf(dragonCheckedInt(g.minX, g.id + " scroll minX"), dragonCheckedInt(g.maxX, g.id + " scroll maxX"), dragonCheckedInt(g.minY, g.id + " scroll minY"), dragonCheckedInt(g.maxY, g.id + " scroll maxY"))
    val scrollRefusals = HashMap<String, String>()
    for (g in srOk.refused) scrollRefusals[g.id] = "the engine refused its scroll range at " + g.nodeId + ": " + g.detail
    val lu = units_LU_PER_PX
    // BG2 R4: the root scroller's scrolling contents start at Chrome's scroll origin. In a right-to-left document that is the left
    // edge of the content overflowing to the left: the leftmost box or line no clipping box holds (html and body never clip here,
    // as their overflow propagates to the viewport); 0 otherwise (paint-samples/gradient.ts rootScrollX on the host).
    var rootX = 0.0
    if (zoomed.root.style.direction == "rtl") {
      val parentOf = HashMap<String, String>()
      for (r in boxes) { val p = r.parent; if (p != null) parentOf[r.id] = p }
      fun depth(id: String): Int { var d = 0; var p = parentOf[id]; while (p != null) { d++; p = parentOf[p] }; return d }
      for (r in boxes) {
        var held = false
        var p = parentOf[r.id]
        while (p != null && !held) {
          val bv = views[p] as? DragonBoxView
          if (depth(p) >= 2 && bv != null && bv.dragonClipView != null) held = true
          p = parentOf[p]
        }
        val a = abs.get(r.id)
        if (!held && a != null && a.x < rootX) rootX = a.x
      }
      // Chrome's scroll origin is a whole point (ToFlooredPoint of the overflow's offset negated): the layer starts at the ceiling.
      rootX = kotlin.math.ceil(rootX / lu) * lu + 0.0
    }
    rootScrolls = dragonViewportScrolls(boxes.map { Pair(it.id, it.parent) }, { id -> abs.get(id)?.let { doubleArrayOf(it.x, it.y, it.x + it.width, it.y + it.height) } }, { id -> zStyles[id]?.position == "fixed" }, { id -> (views[id] as? DragonBoxView)?.dragonClipView != null }, zoomed.root.style.direction == "rtl", input.viewport.width, input.viewport.height, lu, scale)
    setFrame(root.dragonFrame, 0.0, 0.0, kotlin.math.ceil(input.viewport.width * scale), kotlin.math.ceil(input.viewport.height * scale), "root")
    val edges = HashMap<String, DoubleArray>()
    val borders = HashMap<String, DoubleArray>()
    val rects = HashMap<String, LayoutRect>()
    val contentCache = HashMap<String, Double>()
    // BG2: an absolutely positioned box's containing block width (CSS2 §10.1), the padding box of its nearest positioned ancestor
    // or the initial containing block, the viewport's for a fixed box (layout.ts containingBlock); null for an in-flow box.
    fun absoluteBasis(id: String): Double? {
      val z = zStyles[id] ?: throw IllegalStateException("dragon: no zoomed box " + id)
      if (z.position == "fixed") return units_fromCssPx(zoomed.viewport.width)
      if (z.position != "absolute") return null
      var at = zParent[id]
      while (at != null && zStyles[at]?.position == "static") at = zParent[at]
      if (at == null) return units_fromCssPx(zoomed.viewport.width)
      val st = zStyles[at] ?: throw IllegalStateException("dragon: no zoomed box " + at)
      val r = rects[at] ?: throw IllegalStateException("dragon: the containing block " + at + " of " + id + " is not placed")
      val bor = box_resolveBorder(st, zoomed.devicePixelRatio)
      return r.width - bor.left - bor.right
    }
    // What a box's percentage paddings resolve against, as the engine does: its absoluteBasis, or its parent's content width.
    fun contentWidth(id: String): Double {
      val cached = contentCache[id]
      if (cached != null) return cached
      val z = zBoxes[id] ?: throw IllegalStateException("dragon: no box " + id)
      val r = rects[id] ?: throw IllegalStateException("dragon: no rect " + id)
      val parent = zParent[id]
      val cb = absoluteBasis(id) ?: if (parent != null) contentWidth(parent) else units_fromCssPx(zoomed.viewport.width)
      val pad = box_resolvePadding(z.style, cb)
      val bor = box_resolveBorder(z.style, zoomed.devicePixelRatio)
      val w = r.width - bor.left - bor.right - pad.left - pad.right
      contentCache[id] = w
      return w
    }
    fun paddingBasis(id: String): Double {
      val p = zParent[id]
      return absoluteBasis(id) ?: if (p != null) contentWidth(p) else units_fromCssPx(zoomed.viewport.width)
    }
    for (i in boxes.indices) {
      val r = boxes[i]
      if (isLine(r)) continue
      val id = r.id
      val e = snapped[i]
      val v = views[id] ?: throw IllegalStateException("dragon: the engine laid out " + id + ", which the program did not build")
      edges[id] = doubleArrayOf(e.left, e.top, e.right, e.bottom)
      rects[id] = r
      order.add(id)
      parents[id] = r.parent
      var container: ViewGroup = root
      var ox = 0.0
      var oy = 0.0
      val p = r.parent
      if (p != null) {
        val h = hosts[id] ?: p
        val pv = views[h] as? DragonBoxView ?: throw IllegalStateException("dragon: " + id + " has no parent box " + h)
        val pe = edges[h] ?: throw IllegalStateException("dragon: parent " + h + " is not placed")
        val pb = borders[h] ?: throw IllegalStateException("dragon: parent " + h + " has no borders")
        container = pv.dragonContainer
        ox = if (pv.dragonClipView == null) pe[0] else pe[0] + pb[3]
        oy = if (pv.dragonClipView == null) pe[1] else pe[1] + pb[0]
      }
      for (c in companions[id] ?: emptyList<android.view.View>()) {
        container.addView(c)
        setFrame(dragonFrameOf(c), e.left - ox, e.top - oy, e.right - ox, e.bottom - oy, id + " companion")
      }
      container.addView(v as android.view.View)
      setFrame(dragonFrameOf(v), e.left - ox, e.top - oy, e.right - ox, e.bottom - oy, id)
      if (v is DragonBoxView) {
        // An inline box or <br> view is unpainted and has no borders (the compiler refuses inline box borders until INL1b) and no
        // paddings a background reads (the compiler refuses gradients on inline boxes); nor has a list marker's box (GEN-c).
        val marker = zMarkers[id]
        val inline = inlineIds.contains(id) || marker != null
        val zs = if (inline) null else zStyles[id] ?: throw IllegalStateException("dragon: no zoomed box " + id)
        val px = if (zs == null) doubleArrayOf(0.0, 0.0, 0.0, 0.0) else {
          val be = box_resolveBorder(zs, zoomed.devicePixelRatio)
          doubleArrayOf(be.top / lu, be.right / lu, be.bottom / lu, be.left / lu)
        }
        borders[id] = px
        // BG2: the unsnapped border box and the paddings (percentages of the containing block's content width), in LU.
        val a = abs.get(r.id) ?: throw IllegalStateException("dragon: no absolute rect for " + id)
        val padding = if (zs == null) DoubleArray(4) else { val pad = box_resolvePadding(zs, paddingBasis(id)); doubleArrayOf(pad.top, pad.right, pad.bottom, pad.left) }
        v.dragonShape = DragonBoxShape(doubleArrayOf(e.left, e.top, e.right, e.bottom), px, DoubleArray(8), doubleArrayOf(r.width / lu, r.height / lu), doubleArrayOf(a.x, a.y, a.width, a.height), padding, rootX, doubleArrayOf(input.viewport.width * scale, input.viewport.height * scale))
        v.dragonScrollRange = scrollRanges[id]
        v.dragonScrollRefusal = scrollRefusals[id]
        // GEN-c: a symbol marker's paint rect and coverage from the translated paint-marker.ts, at its box's absolute LU origin.
        if (marker != null && marker.kind == "symbol") {
          val mp = paintMarker_markerSymbolPaint(block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, "width"), marker, a.x, a.y)
          v.dragonMarkerRect = intArrayOf(dragonCheckedInt(mp.left - e.left, id + " marker x"), dragonCheckedInt(mp.top - e.top, id + " marker y"), dragonCheckedInt(mp.right - mp.left, id + " marker width"), dragonCheckedInt(mp.bottom - mp.top, id + " marker height"))
          v.dragonMarkerCoverage = mp.coverage.toList()
        }
        val arrow = arrows[id]
        if (arrow != null) dragonSetSelectArrowGeometry(v, arrow, e.left, e.top)
        dragonAfterLayout(v, v.dragonShape, scale)
        v.invalidate()
      }
    }
    // REPL-a: each replaced box's paint rects from its content box (border box less borders and padding against the parent's
    // content width), through the translated engine; the paint modules read them in their after-layout hooks and stages.
    runtimeLeaves.clear()
    for (leaf in zLeaves) {
      val id = leaf.id
      val bv = views[id] as? DragonBoxView ?: throw IllegalStateException("dragon: replaced " + id + " has no box view")
      val e = edges[id] ?: throw IllegalStateException("dragon: replaced " + id + " is not placed")
      val a = abs.get(id) ?: throw IllegalStateException("dragon: no absolute rect for " + id)
      val pId = zParent[id] ?: throw IllegalStateException("dragon: replaced " + id + " has no parent")
      val pad = box_resolvePadding(leaf.style, contentWidth(pId))
      val bor = box_resolveBorder(leaf.style, zoomed.devicePixelRatio)
      val content = ObjectRect(a.x + bor.left + pad.left, a.y + bor.top + pad.top, maxOf(0.0, a.width - bor.left - bor.right - pad.left - pad.right), maxOf(0.0, a.height - bor.top - bor.bottom - pad.top - pad.bottom))
      // An img the app's image sizes (natural kind runtime or followed) is exactly one the engine has no natural sizing for.
      if (replaced_naturalSizingOf(leaf) == null) {
        runtimeLeaves[id] = RuntimeLeaf(leaf, content, e, scale)
        placeRuntimeImage(bv, leaf, content, e, scale)
        dragonAfterLayout(bv, bv.dragonShape, scale)
        continue
      }
      val p = paint_replacedPaint(leaf, content)
      fun rel(r: PixelRect): DoubleArray = doubleArrayOf(r.x - e[0], r.y - e[1], r.width, r.height)
      bv.dragonReplacedContent = rel(p.content)
      bv.dragonReplacedDest = rel(p.dest)
      bv.dragonReplacedDrawn = p.drawn?.let { rel(it) }
      dragonAfterLayout(bv, bv.dragonShape, scale)
      bv.invalidate()
    }
    for (id in order) {
      val tv = views[id] as? DragonTextView ?: continue
      val ctx = block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, "width")
      // Dragon places every glyph from x (device px from the view's left): shaped, the glyph ids and advances are HarfBuzz's for
      // code points [from, to) (shaping_pieceGlyphs); otherwise cmap's ids advance by the instance size times the font-unit
      // advance / unitsPerEm, summed in float as textAdvanceAt does.
      fun glyphRun(text: String, font: TextFont, from: Double, to: Double, x: Double, shifts: List<Double>, what: String): Pair<IntArray, DoubleArray> {
        // A justified line (text-align: justify) moves each glyph right by its code point's shift, the expansions before it.
        fun shift(c: Int): Double = if (shifts.isEmpty()) 0.0 else shifts[c]
        if (from >= to) return Pair(IntArray(0), DoubleArray(0))
        if (bridge.shaped) {
          val pg = shaping_pieceGlyphs(measurer, text, font, from, to)
          val g = pg as? PieceGlyphs_okTrue ?: throw IllegalStateException("dragon: " + id + " " + what + ": the shaped measurer refused its text: " + (pg as PieceGlyphs_okFalse).reason)
          return Pair(IntArray(g.glyphs.size) { dragonCheckedInt(g.glyphs[it], id + " glyph id") }, DoubleArray(g.xs.size) { x + g.xs[it] + shift(dragonCheckedInt(g.chars[it], id + " glyph code point")) })
        }
        val runSize = units_platformFontSize(font.size)
        val cps = text.codePoints().toArray().copyOfRange(from.toInt(), to.toInt())
        val glyphs = IntArray(cps.size)
        val xs = DoubleArray(cps.size)
        // Letter and word spacing follow each glyph as the engine adds them (text.ts letterSpacingAfter and wordSpacingAfter, 16.16).
        val spacing16 = units_textRunLayoutUnit(font.letterSpacing)
        val word16 = units_textRunLayoutUnit(font.wordSpacing)
        // Small caps: a lowercase letter is drawn uppercased at the small-caps size (text.ts smallCapsCodePoint and smallCapsFontSize).
        val smallSize = if (font.smallCaps) text_smallCapsFontSize(font.size) else runSize
        var pen = 0f
        for ((n, cp) in cps.withIndex()) {
          val drawn = if (font.smallCaps) dragonCheckedInt(text_smallCapsCodePoint(cp.toDouble()), id + " small-caps code point") else cp
          val gid = bridge.glyph(drawn)
          glyphs[n] = gid
          xs[n] = x + pen.toDouble() + shift(n)
          pen = pen + ((if (drawn == cp) runSize else smallSize) * bridge.advanceUnits(gid) / bridge.data.unitsPerEm).toFloat() + ((text_letterSpacingAfter(cp.toDouble(), spacing16) + text_wordSpacingAfter(cp.toDouble(), word16)) / 65536).toFloat()
        }
        return Pair(glyphs, xs)
      }
      // GEN-c: a text marker's text is one line at the engine's text fragment in the marker box (marker.ts layoutMarker): its whole
      // text from the fragment's left, on the marker line's baseline, in the marker's font. It has no decorations (computed-checks.ts).
      val marker = zMarkerTexts[id]
      if (marker != null) {
        val e = edges[id] ?: throw IllegalStateException("dragon: marker text " + id + " is not placed")
        val mt = marker.text ?: throw IllegalStateException("dragon: marker text " + id + " has no text")
        val ma = abs.get(marker.id) ?: throw IllegalStateException("dragon: no absolute rect for " + marker.id)
        val lines = boxes.indices.filter { isLine(boxes[it]) && boxes[it].parent == id }
        if (lines.size != 1) throw IllegalStateException("dragon: marker text " + id + " has " + lines.size + " line rects, not 1")
        val i = lines[0]
        val r = boxes[i]
        val a = abs.get(r.id) ?: throw IllegalStateException("dragon: no absolute rect for " + r.id)
        val font = inline_fontMetricsOf(ctx, marker.id, marker.font)
        val xLU = a.x - e[0] * lu
        val run = glyphRun(mt, inline_fontOf(marker.font), 0.0, mt.codePointCount(0, mt.length).toDouble(), xLU / lu, emptyList(), "marker")
        val top = units_snapEdge(ma.y)
        val baseline = snapped[i].top + font.ascent / lu
        val spec = DragonLineSpec(mt, run.first, run.second, xLU, r.width, dragonCheckedInt(top - e[1], id + " line top"), dragonCheckedInt(baseline - e[1], id + " baseline"), 0, mt.length, IntArray(0), DoubleArray(0), 0.0, "")
        textMetrics[id] = doubleArrayOf(font.ascent / lu, font.descent / lu, a.y - e[1] * lu)
        tv.dragonConfigure(bridge, marker.font.family, units_platformFontSize(marker.font.size).toFloat(), listOf(spec), scale)
        continue
      }
      val pId = zParent[id] ?: throw IllegalStateException("dragon: text " + id + " has no container")
      val p = zBoxes[pId] ?: throw IllegalStateException("dragon: no container " + pId)
      val e = edges[id] ?: throw IllegalStateException("dragon: text " + id + " is not placed")
      // The engine's own lines: inline.ts placeLines (buildIfc, then placeIfcLines), translated, over the zoomed context. Each
      // line gives this leaf's piece; a piece's leaf index is into the same formatting context's leaves.
      val ifc = inline_buildIfc(ctx, p)
      val leaves = ifc.leaves
      val li = leaves.indexOfFirst { it.id == id }
      if (li < 0) throw IllegalStateException("dragon: no leaf " + id)
      val leafText = leaves[li].text
      fun utf16(cp: Int): Int = leafText.offsetByCodePoints(0, cp)
      val placed = inline_placeIfcLines(ctx, p, ifc, contentWidth(pId))
      val pieces = boxes.indices.filter { isLine(boxes[it]) && boxes[it].parent == id }
      // The instance size of the leaf's computed font size in the resolved input (environment.ts), at the device scale.
      val size = units_platformFontSize(leaves[li].font.size)
      val specs = ArrayList<DragonLineSpec>()
      // P6b: each painted fragment's accessible name and its rect in device px from the view's top-left.
      val axNames = ArrayList<String>()
      val axRects = ArrayList<DoubleArray>()
      // TDEC-b: each line's piece left, width and top in zoomed px from the root, for the after-text hooks; TDEC-d: its shown code
      // points and glyph pens in zoomed px from the root.
      val geometry = ArrayList<DoubleArray>()
      val geometryCps = ArrayList<DoubleArray>()
      val geometryPens = ArrayList<DoubleArray>()
      var viewMetrics: DoubleArray? = null
      var firstBaselineOffset: Double? = null
      // Small caps: each glyph's instance size in device px, 0 for the view's font (none unless the font has small caps).
      fun glyphSizes(text: String, font: TextFont, from: Double, to: Double, what: String): DoubleArray {
        if (!font.smallCaps || from >= to) return DoubleArray(0)
        val runSize = units_platformFontSize(font.size)
        if (bridge.shaped) {
          val pg = shaping_pieceGlyphs(measurer, text, font, from, to)
          val g = pg as? PieceGlyphs_okTrue ?: throw IllegalStateException("dragon: " + id + " " + what + ": the shaped measurer refused its text: " + (pg as PieceGlyphs_okFalse).reason)
          return DoubleArray(g.sizes.size) { if (g.sizes[it] == runSize) 0.0 else g.sizes[it] }
        }
        val small = text_smallCapsFontSize(font.size)
        val cps = text.codePoints().toArray().copyOfRange(from.toInt(), to.toInt())
        return DoubleArray(cps.size) { if (text_smallCapsCodePoint(cps[it].toDouble()) == cps[it].toDouble()) 0.0 else small }
      }
      val leafFont = inline_leafFontOf(leaves[li])
      // P6b: a leaf text-overflow truncates is exposed whole (dragonSetAccessibleWhole).
      val elided = placed.any { l -> l.pieces.any { it.leaf.toInt() == li && it.truncated } || l.ellipsis?.leaf?.toInt() == li }
      // Preserved text (TXT2-c) can give a leaf several pieces on one line: its text, its hanging spaces and its line feeds.
      for (line in placed) for (piece in line.pieces) {
        if (piece.leaf.toInt() != li) continue
        // One font per text view: every line's ascent and descent are the view's; its content top below the view top is the line's.
        val known = viewMetrics
        if (known != null && (known[0] != piece.ascent / lu || known[1] != piece.descent / lu)) throw IllegalStateException("dragon: " + id + ": line ascent " + (piece.ascent / lu) + " and descent " + (piece.descent / lu) + " differ from the text view's " + known[0] + " and " + known[1])
        // TXT2-f: a truncated piece is two fragments, its whole run unpainted and then its painted part (inline.ts collectFragments);
        // the line's ellipsis follows the leaf it names, on the line's baseline in the line's font (truncate.ts).
        val widths = if (piece.truncated) doubleArrayOf(piece.width, piece.truncatedWidth) else doubleArrayOf(piece.width)
        val ellipsis = line.ellipsis?.takeIf { it.leaf.toInt() == li }
        for ((n, width) in widths.withIndex()) {
          val k = specs.size
          if (k >= pieces.size) throw IllegalStateException("dragon: " + id + ": the engine's breaks give more lines than its layout (" + pieces.size + ")")
          val i = pieces[k]
          val r = boxes[i]
          if (width != r.width) throw IllegalStateException("dragon: " + id + " line " + k + ": the engine's break gives width " + width + " LU, its layout " + r.width + " LU")
          val a = abs.get(r.id) ?: throw IllegalStateException("dragon: no absolute rect for " + r.id)
          // The content top in LU below the view's snapped top, unsnapped like xLU: an atomic inline can put it off the device px grid.
          viewMetrics = (viewMetrics ?: doubleArrayOf(piece.ascent / lu, piece.descent / lu)) + doubleArrayOf(a.y - e[1] * lu)
          val top = units_snapEdge(a.y - (piece.top - line.top))
          var baseline = snapped[i].top + piece.ascent / lu
          // The single-run-baseline plant: every line takes the first line's baseline below its line top.
          val f = firstBaselineOffset
          if (f != null && DRAGON_SINGLE_RUN_BASELINE_PLANT != 0.0) baseline = top + f else if (f == null) firstBaselineOffset = baseline - top
          val xLU = a.x - e[0] * lu
          val painted = n == widths.size - 1
          val paintEnd = if (painted) piece.paintEnd else piece.start
          val from = utf16(piece.start.toInt())
          val text = leafText.substring(from, utf16(paintEnd.toInt()))
          val run = glyphRun(leafText, leafFont, piece.start, paintEnd, xLU / lu, piece.shifts, "line " + k)
          var dots = Pair(IntArray(0), DoubleArray(0))
          var dotsSize = 0.0
          var dotsFace = ""
          if (painted && ellipsis != null) {
            dots = glyphRun(ellipsis.text, ellipsis.font, 0.0, ellipsis.text.codePointCount(0, ellipsis.text.length).toDouble(), (xLU + ellipsis.x - piece.x) / lu, emptyList(), "ellipsis")
            dotsSize = units_platformFontSize(ellipsis.font.size)
            dotsFace = ellipsis.font.family
          }
          // TDEC-b, TDEC-d: one geometry entry per line, the painted fragment's.
          if (painted) {
            // A <br> ends the line: the collapsible spaces before it are removed, not hung (css-text-3 §4.1.3), so the name ends there.
            val nameEnd = if (line.breaks.isNotEmpty() && line.pieces.last() === piece) piece.visibleEnd else piece.end
            axNames.add(leafText.substring(from, utf16(nameEnd.toInt())))
            axRects.add(doubleArrayOf(a.x / lu - e[0], a.y / lu - e[1], a.width / lu, a.height / lu))
            geometry.add(doubleArrayOf(a.x / lu, width / lu, a.y / lu))
            geometryCps.add(text.codePoints().toArray().map { it.toDouble() }.toDoubleArray())
            geometryPens.add(DoubleArray(run.second.size) { run.second[it] + e[0] })
          }
          specs.add(DragonLineSpec(text, run.first, run.second, xLU, width, dragonCheckedInt(top - e[1], id + " line top"), dragonCheckedInt(baseline - e[1], id + " baseline"), from, utf16(piece.end.toInt()), dots.first, dots.second, dotsSize, dotsFace, glyphSizes(leafText, leafFont, piece.start, paintEnd, "line " + k)))
        }
      }
      if (specs.size != pieces.size) throw IllegalStateException("dragon: " + id + ": the engine's breaks give " + specs.size + " lines, its layout " + pieces.size)
      val vm = viewMetrics
      if (vm != null) textMetrics[id] = vm else textMetrics.remove(id)
      // The leaf's face (Ahem or a bundled real face, as the measurer laid it out).
      tv.dragonConfigure(bridge, leafFont.family, size.toFloat(), specs, scale)
      if (elided) tv.dragonSetAccessibleWhole(leafText) else tv.dragonSetAccessibleLines(axNames, axRects)
      // TDEC-b: the after-text hooks get the engine geometry: the lines, the text's ascent and zoomed size, the container's strut
      // and its inline boxes' (the decorating fonts), and the text view's absolute device px origin.
      val cv = views[pId] as? DragonBoxView
      val strut = p.strut
      if (cv != null && strut != null && vm != null) {
        val boxFonts = HashMap<String, DoubleArray>()
        for ((b, ib) in ifc.boxes.withIndex()) boxFonts[ib.id] = doubleArrayOf(ifc.boxMetrics[b].ascent / lu, ifc.boxMetrics[b].ascent / lu, ib.font.size)
        dragonAfterText(cv, tv, DragonTextGeometry(id, geometry, geometryCps, geometryPens, doubleArrayOf(vm[0], vm[0], leaves[li].font.size), doubleArrayOf(ifc.strut.ascent / lu, ifc.strut.ascent / lu, strut.font.size), boxFonts, doubleArrayOf(e[0], e[1]), scale))
      }
    }
    // Each inline box's fragments, one per line it is on (the engine's "<box>:line<j>"), with that line's baseline.
    inlineLines.clear()
    val fragments = LinkedHashMap<String, ArrayList<Int>>()
    for (i in boxes.indices) {
      val r = boxes[i]
      val p = r.parent
      if (isLine(r) && p != null && inlineIds.contains(p)) fragments.getOrPut(p) { ArrayList() }.add(i)
    }
    for ((bId, idx) in fragments) {
      val pId = zParent[bId] ?: throw IllegalStateException("dragon: inline box " + bId + " has no container")
      val p = zBoxes[pId] ?: throw IllegalStateException("dragon: no container " + pId)
      val be = edges[bId] ?: throw IllegalStateException("dragon: inline box " + bId + " is not placed")
      val ctx = block_newCtx(measurer, zoomed.devicePixelRatio, block_NO_ENGINE_FAULTS, grid_NO_GRID_FAULTS, "width")
      val ifc = inline_buildIfc(ctx, p)
      val b = ifc.boxes.indexOfFirst { it.id == bId }
      if (b < 0) throw IllegalStateException("dragon: no inline box " + bId + " in " + pId)
      val offsets = ArrayList<Double>()
      val placedLines = inline_placeIfcLines(ctx, p, ifc, contentWidth(pId))
      for (line in placedLines) {
        for (r in inline_boxLineRects(ctx, ifc, line, b.toDouble())) offsets.add(line.baseline - r.y)
      }
      // A context with no line box gives each inline box one empty fragment at the content start (inline.ts collectFragments),
      // on no line, so its baseline is its own top.
      if (placedLines.isEmpty()) offsets.add(0.0)
      if (offsets.size != idx.size) throw IllegalStateException("dragon: " + bId + ": the engine's lines give " + offsets.size + " fragments, its layout " + idx.size)
      inlineLines[bId] = idx.indices.map { j -> val e = snapped[idx[j]]; doubleArrayOf(e.left - be[0], e.top - be[1], e.right - be[0], e.bottom - be[1], offsets[j] / lu) }
    }
    dragonAfterTree(root)
  }

  /** The dump read back from the live tree: frames from the layout positions up to the root (dragonLayoutOffset), divided by density. */
  /** environment (MQ-R1): a state mount's Dragon root view environment; null for a layout case. */
  fun dump(c: DragonCase, scale: Double, device: DumpDevice, pixels: DumpPixels, timing: DumpTiming, environment: DumpEnvironment? = null): Dump {
    val s = scale
    val nodes = ArrayList<DumpNodes>()
    for (id in order) {
      val v = views[id] ?: continue
      val view = v as android.view.View
      val at = dragonLayoutOffset(view, root)
      val l = at[0].toDouble()
      val t = at[1].toDouble()
      val rr = l + view.width
      val b = t + view.height
      val lines = ArrayList<DumpNodesLines>()
      if (v is DragonTextView && v.specs.isNotEmpty()) {
        val m = textMetrics[id] ?: throw IllegalStateException("dragon: " + id + ": a text view with lines has no line metrics")
        // Each line as Dragon placed it in the live view: the run from the view's live position, snapped with the one snap rule.
        if (m.size != 2 + v.specs.size) throw IllegalStateException("dragon: " + id + ": " + (m.size - 2) + " line metrics for " + v.specs.size + " lines")
        for ((k, x) in v.specs.withIndex()) {
          // The content box snapped from its LU edges like left and right (snapRect): at a fractional DPR its top below the
          // line top need not be whole device px (INL2a: an atomic inline sets the line's baseline).
          val top = units_snapEdge(t * units_LU_PER_PX + m[2 + k])
          val bottom = units_snapEdge(t * units_LU_PER_PX + m[2 + k] + (m[0] + m[1]) * units_LU_PER_PX)
          val left = units_snapEdge(l * units_LU_PER_PX + x.xLU)
          val right = units_snapEdge(l * units_LU_PER_PX + x.xLU + x.widthLU)
          val baseline = t + x.baseline
          lines.add(DumpNodesLines(DumpNodesLinesFrame(left / s, top / s, (right - left) / s, (bottom - top) / s), DumpNodesLinesDeviceEdges(left, top, right, bottom), (baseline - top) / s, x.start.toDouble(), x.end.toDouble()))
        }
      } else {
        // An inline box's lines are its fragments, placed from the box view's live position; it has no text, so offsets 0 to 0.
        for (f in inlineLines[id] ?: emptyList()) {
          val e = doubleArrayOf(l + f[0], t + f[1], l + f[2], t + f[3])
          lines.add(DumpNodesLines(DumpNodesLinesFrame(e[0] / s, e[1] / s, (e[2] - e[0]) / s, (e[3] - e[1]) / s), DumpNodesLinesDeviceEdges(e[0], e[1], e[2], e[3]), f[4] / s, 0.0, 0.0))
        }
      }
      nodes.add(DumpNodes(id, parents[id], v.dragonKind, view.javaClass.name, DumpNodesFrame(l / s, t / s, (rr - l) / s, (b - t) / s), DumpNodesDeviceEdges(l, t, rr, b), v.dragonApplied(), lines))
    }
    return Dump("android-emu", DumpCase(c.id, c.fixture, s, DumpCaseViewport(c.viewportWidth, c.viewportHeight), c.direction, c.compilerDigest, c.expectedDigest(s)), device, nodes, pixels, timing, environment)
  }
}

/**
 * A view's layout position in root's coordinates with every view transform ignored (PNT2): the dump's frames are the engine's
 * untransformed boxes, and a transform is paint, proven by the pixel lane and Chrome's content quads. Without transforms it equals
 * getLocationInWindow(view) minus getLocationInWindow(root).
 */
/**
 * D3: whether the root scroller has a scroll range (Chrome's pixel-snapped scroll size past its client size): a box or line that
 * no clipping box below body holds and no fixed box carries reaches past the viewport's end edges, or its start edge in rtl.
 */
fun dragonViewportScrolls(boxes: List<Pair<String, String?>>, rect: (String) -> DoubleArray?, fixed: (String) -> Boolean, clips: (String) -> Boolean, rtl: Boolean, width: Double, height: Double, lu: Double, scale: Double): Boolean {
  val parentOf = HashMap<String, String>()
  for ((id, p) in boxes) if (p != null) parentOf[id] = p
  fun depth(id: String): Int { var d = 0; var p = parentOf[id]; while (p != null) { d++; p = parentOf[p] }; return d }
  // The engine's rects are in device px already (the input carries the scale); the viewport is in CSS px.
  fun px(v: Double): Double = kotlin.math.floor(v / lu + 0.5)
  fun snap(css: Double): Double = kotlin.math.floor(css * scale + 0.5)
  for ((id, _) in boxes) {
    if (fixed(id)) continue
    var out = false
    var p = parentOf[id]
    while (p != null && !out) {
      if (fixed(p) || (depth(p) >= 2 && clips(p))) out = true
      p = parentOf[p]
    }
    val r = rect(id)
    if (out || r == null) continue
    if (px(r[3]) > snap(height) || (if (rtl) px(-r[0]) > 0 else px(r[2]) > snap(width))) return true
  }
  return false
}

fun dragonLayoutOffset(v: android.view.View, root: android.view.View): IntArray {
  var x = 0
  var y = 0
  var c = v
  while (c !== root) {
    val p = c.parent as? android.view.View ?: throw IllegalStateException("dragon: a dumped view is not inside the root")
    x += c.left - p.scrollX
    y += c.top - p.scrollY
    c = p
  }
  return intArrayOf(x, y)
}

/** Sets a Dragon frame (left, top, right, bottom in device px) through the checked conversion. */
fun dragonSetFrame(f: IntArray, l: Double, t: Double, r: Double, b: Double, what: String) {
  f[0] = dragonCheckedInt(l, what + " left")
  f[1] = dragonCheckedInt(t, what + " top")
  f[2] = dragonCheckedInt(r, what + " right")
  f[3] = dragonCheckedInt(b, what + " bottom")
}

/** One generated sample point of a case, in device px of the capture. */
class DragonPoint(val x: Int, val y: Int, val rule: String)

/**
 * The host's run file (the P5 points protocol), tab separated: "case <id>" lines name the cases in order, "point <id> <x> <y> <rule>"
 * lines are a case's generated sample points in device px, and "hold 1" makes the app wait after each case until the host has
 * taken its OS screenshot (the host then writes release-<id> into the files dir).
 */
class DragonRun(val ids: List<String>, val points: Map<String, List<DragonPoint>>, val hold: Boolean)

fun dragonReadRun(f: java.io.File): DragonRun? {
  if (!f.exists()) return null
  val ids = ArrayList<String>()
  val points = HashMap<String, ArrayList<DragonPoint>>()
  var hold = false
  for (line in f.readText().split("\n")) {
    if (line.isEmpty()) continue
    val p = line.split("\t")
    if (p[0] == "case" && p.size == 2) ids.add(p[1])
    else if (p[0] == "hold" && p.size == 2) hold = p[1] == "1"
    else if (p[0] == "point" && p.size == 5) points.getOrPut(p[1]) { ArrayList() }.add(DragonPoint(p[2].toInt(), p[3].toInt(), p[4]))
    else throw IllegalStateException("dragon: bad run file line: " + line)
  }
  return DragonRun(ids, points, hold)
}

/** The capture's RGBA8 pixels at the generated points (a point outside the capture fails loudly). */
fun dragonSamples(rgba: ByteArray, w: Int, h: Int, points: List<DragonPoint>): List<DumpPixelsSamples> = points.map { p ->
  if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) throw IllegalStateException("dragon: sample point " + p.x + "," + p.y + " (" + p.rule + ") is outside the " + w + "x" + h + " capture")
  val i = (p.y * w + p.x) * 4
  DumpPixelsSamples(p.x.toDouble(), p.y.toDouble(), listOf(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]).map { (it.toInt() and 0xff).toDouble() }, p.rule)
}
`;

export type SupportFile = { readonly path: string; readonly text: string };

const header = (comment: string, what: string): string => `${comment} GENERATED by dragon emit/native-support.ts (${NATIVE_SUPPORT_VERSION}): ${what}. Do not edit.\n`;

/**
 * Raster plants of the support code: glyph-offset-1 draws every glyph 1 device px right of the engine's position (P5), and
 * glyph-offset-y-1 1 device px below it (T093); the paint modules add theirs, and MQ-R2 its reduced-motion and colour-scheme
 * reading plants.
 */
export type SupportPlant = 'glyph-offset-1' | 'glyph-offset-y-1' | PaintPlantName | MediaPlantName | 'single-run-baseline';

type PlantReplacement = { readonly name: SupportPlant; readonly replace: { readonly [B in NativeBackend]: readonly [string, string] } };

/** A glyph plant or the line plant: its constant goes from 0 to 1. */
const glyphPlant = (name: SupportPlant, uikit: string, android: string): PlantReplacement => ({
  name,
  replace: { uikit: [`${uikit}0\n`, `${uikit}1\n`], 'android-views': [`${android}0.0\n`, `${android}1.0\n`] },
});

/** Registration point (EMS): every support plant, the glyph plants first, then the paint modules' plants in registry order, then
 * the INL1a line plant (appended): every line of a text view after the first takes its first line's baseline offset. */
const PLANT_REPLACEMENTS: readonly PlantReplacement[] = [
  glyphPlant('glyph-offset-1', 'public let dragonGlyphPlantDevicePx: Double = ', 'const val DRAGON_GLYPH_PLANT_DEVICE_PX = '),
  glyphPlant('glyph-offset-y-1', 'public let dragonGlyphPlantYDevicePx: Double = ', 'const val DRAGON_GLYPH_PLANT_Y_DEVICE_PX = '),
  ...(paintPlants() as readonly PlantReplacement[]),
  glyphPlant('single-run-baseline', 'public let dragonSingleRunBaselinePlant: Double = ', 'const val DRAGON_SINGLE_RUN_BASELINE_PLANT = '),
  // MQ-R2: the media runtime's reading plants.
  ...mediaPlants(),
];

export const SUPPORT_PLANTS: readonly SupportPlant[] = PLANT_REPLACEMENTS.map((p) => p.name);

/** The support files of a backend, relative to the generated source root; a plant changes only its one replacement. */
export function emitNativeSupport(backend: NativeBackend, plant: SupportPlant | null = null): GeneratedFile[] {
  const files = supportFiles(backend);
  if (plant === null) return files;
  const def = PLANT_REPLACEMENTS.find((p) => p.name === plant);
  if (def === undefined) throw new Error(`no support plant ${plant}`);
  const [from, to] = def.replace[backend];
  return applyPlant(files, from, to, `the ${plant} plant in the ${backend} support`);
}

/** Replaces a plant's one source text; throws unless it occurs exactly once across the files, so a plant changes one place. */
export function applyPlant(files: readonly GeneratedFile[], from: string, to: string, what: string): GeneratedFile[] {
  const count = files.reduce((n, f) => n + f.text.split(from).length - 1, 0);
  if (count !== 1) throw new Error(`${what}: ${JSON.stringify(from)} occurs ${count} times, not once`);
  return files.map((f) => (f.text.includes(from) ? { ...f, text: f.text.replace(from, to) } : f));
}

/** The members every paint module adds to the DragonBoxView class body, in registry order. */
function boxMembers(backend: NativeBackend): string {
  return nativePaints(backend).map((m) => m.native.boxMembers).join('');
}

/** The registration points of the paint modules (EMS): stage dispatch, after-layout hooks, readback, rounded paths and the container factory. */
function paintStagesSource(backend: NativeBackend): string {
  const paints = nativePaints(backend);
  const ios = backend === 'uikit';
  const calls = (fns: readonly string[], args: string): string => fns.map((f) => `  ${f}(${args})\n`).join('');
  const stages = PAINT_STAGES.map((st) => `  // ${st}\n${calls(stagePainters(backend, st), ios ? 'v, ctx, shape' : 'v, canvas, shape')}`).join('');
  const after = calls(paints.flatMap((m) => (m.native.afterLayout === null ? [] : [m.native.afterLayout])), 'v, shape, scale');
  const applied = paints.flatMap((m) => (m.native.applied === null ? [] : [m.native.applied]));
  const afterText = calls(paints.flatMap((m) => (m.native.afterText === undefined ? [] : [m.native.afterText])), 'v, tv, g');
  const afterTree = calls(paints.flatMap((m) => (m.native.afterTree === undefined ? [] : [m.native.afterTree])), 'root');
  const rounded = soleHook(backend, 'roundedPath');
  const container = soleHook(backend, 'container');
  if (ios) {
    return `import UIKit

/// Registration point (EMS): the box paint stages in CSS order (outer shadow, background, background layers, inset shadow, border,
/// outline); each stage calls its paint modules' painters in registry order. backgroundColor is drawn by UIKit beneath draw(_:).
public func dragonPaintBox(_ v: DragonBoxView, _ ctx: CGContext, _ shape: DragonBoxShape) {
  // Visibility (T150a): a hidden box paints none of its own stages.
  if !v.dragonVisible { return }
${stages}}

/// Registration point (EMS): after every layout, each paint module's hook in registry order.
public func dragonAfterLayout(_ v: DragonBoxView, _ shape: DragonBoxShape, _ scale: Double) {
${after}}

/// TDEC-b: the engine geometry of one text view after the text pass: per line the piece's left, width and top in zoomed px from
/// the root, and (TDEC-d) its shown code points and glyph pens in zoomed px from the root; the text's, the container strut's and
/// each inline box's [float ascent, ascent, zoomed size]; the text view's absolute origin in device px; the device scale.
public struct DragonTextGeometry {
  public let id: String
  public let lines: [[Double]]
  public let cps: [[Double]]
  public let pens: [[Double]]
  public let textFont: [Double]
  public let strutFont: [Double]
  public let boxFonts: [String: [Double]]
  public let origin: [Double]
  public let scale: Double
}

/// Registration point (TDEC-b): after the text pass configures a text view, each paint module's after-text hook in registry order.
public func dragonAfterText(_ v: DragonBoxView, _ tv: DragonTextView, _ g: DragonTextGeometry) {
${afterText}}

/// Registration point: once a layout has placed every view of the tree, each paint module's after-tree hook in registry order.
public func dragonAfterTree(_ root: DragonRootView) {
${afterTree}}

/// Registration point (EMS): a box's applied values, each paint module's readback in registry order.
public func dragonPaintApplied(_ v: DragonBoxView) -> DumpJsonObject {
  var o: DumpJsonObject = []
${applied.map((f) => `  o += ${f}(v)\n`).join('')}  return o
}

/// Registration point (EMS): the rounded border-box path (inner false) or padding-box path (inner true) of a shape, from the
/// radius module; nil means the stages draw and clip the rectangle.
public func dragonRoundedPath(_ v: DragonBoxView, _ shape: DragonBoxShape, inner: Bool) -> CGPath? {
  return ${rounded === null ? 'nil' : `${rounded}(v, shape, inner)`}
}

/// Registration point (EMS): the view a clipping box hosts its children in.
public func dragonMakeContainer() -> DragonClipView {
  return ${container === null ? 'DragonClipView()' : `${container}()`}
}
`;
  }
  return `package dev.dragon.views

import android.content.Context
import android.graphics.Canvas
import android.graphics.Path
import dev.dragon.dump.DumpJson

/**
 * Registration point (EMS): the box paint stages in CSS order (outer shadow, background, background layers, inset shadow, border,
 * outline); each stage calls its paint modules' painters in registry order. The ColorDrawable background is drawn beneath onDraw.
 */
fun dragonPaintBox(v: DragonBoxView, canvas: Canvas, shape: DragonBoxShape) {
  // Visibility (T150a): a hidden box paints none of its own stages.
  if (!v.dragonVisible) return
${stages}}

/** Registration point (EMS): after every layout, each paint module's hook in registry order. */
fun dragonAfterLayout(v: DragonBoxView, shape: DragonBoxShape, scale: Double) {
${after}}

/**
 * TDEC-b: the engine geometry of one text view after the text pass: per line the piece's left, width and top in zoomed px from the
 * root, and (TDEC-d) its shown code points and glyph pens in zoomed px from the root; the text's, the container strut's and each
 * inline box's [float ascent, ascent, zoomed size]; the text view's absolute origin in device px; the device scale.
 */
class DragonTextGeometry(val id: String, val lines: List<DoubleArray>, val cps: List<DoubleArray>, val pens: List<DoubleArray>, val textFont: DoubleArray, val strutFont: DoubleArray, val boxFonts: Map<String, DoubleArray>, val origin: DoubleArray, val scale: Double)

/** Registration point (TDEC-b): after the text pass configures a text view, each paint module's after-text hook in registry order. */
fun dragonAfterText(v: DragonBoxView, tv: DragonTextView, g: DragonTextGeometry) {
${afterText}}

/** Registration point: once a layout has placed every view of the tree, each paint module's after-tree hook in registry order. */
fun dragonAfterTree(root: DragonRootView) {
${afterTree}}

/** Registration point (EMS): a box's applied values, each paint module's readback in registry order. */
fun dragonPaintApplied(v: DragonBoxView): List<Pair<String, DumpJson>> {
  val o = ArrayList<Pair<String, DumpJson>>()
${applied.map((f) => `  o.addAll(${f}(v))\n`).join('')}  return o
}

/**
 * Registration point (EMS): the rounded border-box path (inner false) or padding-box path (inner true) of a shape, from the radius
 * module; null means the stages draw and clip the rectangle.
 */
fun dragonRoundedPath(v: DragonBoxView, shape: DragonBoxShape, inner: Boolean): Path? = ${rounded === null ? 'null' : `${rounded}(v, shape, inner)`}

/** Registration point (EMS): the view a clipping box hosts its children in. */
fun dragonMakeContainer(ctx: Context): DragonClipView = ${container === null ? 'DragonClipView(ctx)' : `${container}(ctx)`}
`;
}

/** Registration point (EMS, RT-13 style): the support files of a backend, then the paint stages file, then one file per paint module that has native code. */
function supportFiles(backend: NativeBackend): GeneratedFile[] {
  const paint = nativePaints(backend).flatMap((m) => (m.native.file === null ? [] : [{ name: m.name, stem: m.stem, text: m.native.file }]));
  if (backend === 'uikit') {
    return [
      { path: 'Support/DragonChecked.swift', text: header('//', 'checked conversions') + SWIFT_CHECKED },
      { path: 'Support/DragonFontTables.swift', text: header('//', 'font table reads and the bridge self-check') + SWIFT_FONT_TABLES },
      { path: 'Support/DragonViews.swift', text: header('//', 'the Dragon views and the glyph-placing text view') + swiftViews() },
      { path: 'Support/DragonBridge.swift', text: header('//', 'the measurer bridge') + SWIFT_BRIDGE },
      { path: 'Support/DragonTree.swift', text: header('//', 'the native tree, engine application and dump readback') + SWIFT_TREE },
      { path: 'Support/DragonPaintStages.swift', text: header('//', 'the paint registration points') + paintStagesSource(backend) },
      ...paint.map((m) => ({ path: `Support/Paint/${m.stem}.swift`, text: header('//', `the ${m.name} paint module`) + m.text })),
      ...runtimeSupportFiles(backend, (what) => header('//', what)),
    ];
  }
  return [
    { path: 'kotlin/dev/dragon/views/DragonChecked.kt', text: header('//', 'checked conversions') + KOTLIN_CHECKED },
    { path: 'kotlin/dev/dragon/views/DragonFontTables.kt', text: header('//', 'font table reads and the bridge self-check') + KOTLIN_FONT_TABLES },
    { path: 'kotlin/dev/dragon/views/DragonViews.kt', text: header('//', 'the Dragon views and the glyph-placing text view') + kotlinViews() },
    { path: 'kotlin/dev/dragon/views/DragonBridge.kt', text: header('//', 'the measurer bridge') + KOTLIN_BRIDGE },
    { path: 'kotlin/dev/dragon/views/DragonTree.kt', text: header('//', 'the native tree, engine application and dump readback') + KOTLIN_TREE },
    { path: 'kotlin/dev/dragon/views/DragonPaintStages.kt', text: header('//', 'the paint registration points') + paintStagesSource(backend) },
    // Paint module files sit under views/paint and keep package dev.dragon.views, so the case code needs no new import.
    ...paint.map((m) => ({ path: `kotlin/dev/dragon/views/paint/${m.stem}.kt`, text: header('//', `the ${m.name} paint module`) + m.text })),
    ...runtimeSupportFiles(backend, (what) => header('//', what)),
  ];
}

/** The support file paths per backend. */
export const SUPPORT_FILES: { readonly [B in NativeBackend]: readonly string[] } = {
  uikit: emitNativeSupport('uikit').map((f) => f.path),
  'android-views': emitNativeSupport('android-views').map((f) => f.path),
};

/** The checked-conversion source alone, for the host trap tests (it imports only Foundation, or nothing on Kotlin). */
export function checkedConversionSource(backend: NativeBackend): string {
  return backend === 'uikit' ? SWIFT_CHECKED : KOTLIN_CHECKED;
}

const supportDigests = new Map<NativeBackend, string>();

/**
 * The digest of the emitted support code of a backend, recorded in the generated case headers. The support code is fixed for a
 * build, so it is hashed once per backend: every compile's native digests read it, and rehashing was a quarter of a compile.
 */
export function supportDigest(backend: NativeBackend): string {
  let d = supportDigests.get(backend);
  if (d === undefined) {
    d = sha256Hex(emitNativeSupport(backend).map((f) => `${f.path}\n${f.text}`).join('\n')).slice(0, 16);
    supportDigests.set(backend, d);
  }
  return d;
}

// ---------------------------------------------------------------- shared emission helpers

export type Lang = 'swift' | 'kotlin';

/** A string literal, escaping everything outside printable ASCII (and $ in Kotlin). */
export function stringLit(lang: Lang, s: string): string {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (ch === '"' || ch === '\\') out += `\\${ch}`;
    else if (lang === 'kotlin' && ch === '$') out += '\\$';
    else if (cp >= 0x20 && cp < 0x7f) out += ch;
    else if (lang === 'swift') out += `\\u{${cp.toString(16)}}`;
    else if (cp < 0x10000) out += `\\u${cp.toString(16).padStart(4, '0')}`;
    else out += `\\u${ch.charCodeAt(0).toString(16)}\\u${ch.charCodeAt(1).toString(16)}`;
  }
  return `${out}"`;
}

/** A Double literal that reads back as the same double in Swift and Kotlin. */
export function doubleLit(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`non-finite number ${v} in an engine input`);
  if (Object.is(v, -0)) return '-0.0';
  const s = String(v);
  return /[.e]/.test(s) ? s.replace(/e\+?/, 'E') : `${s}.0`;
}

/** LayoutStyle fields in the order of the translated class's constructor (input.ts). */
export const STYLE_FIELDS = [
  'display', 'position', 'float', 'top', 'right', 'bottom', 'left', 'overflowX', 'overflowY', 'direction', 'boxSizing', 'width', 'height', 'minWidth', 'minHeight',
  'maxWidth', 'maxHeight', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'flexDirection', 'flexWrap', 'flexGrow', 'flexShrink', 'flexBasis', 'order',
  'justifyContent', 'alignItems', 'alignSelf', 'alignContent', 'rowGap', 'columnGap', 'textAlign', 'aspectRatio', 'verticalAlign', 'textOverflow', 'textIndent', 'lineClamp', 'containLayout',
  'containPaint', 'containSize', 'containIntrinsicWidth', 'containIntrinsicHeight', 'textWrapStyle', 'multicol', 'textBoxTrim', 'grid', 'gridItem', 'anchor', 'zoom',
] as const;

const VALUE_CLASSES: Readonly<Record<string, string>> = {
  px: 'Px', percent: 'Percent', auto: 'Auto', none: 'NoneValue', content: 'ContentValue', normal: 'NormalValue', number: 'NumberValue', 'device-px': 'DevicePx',
  fr: 'Fr', 'min-content': 'MinContent', 'max-content': 'MaxContent', 'fit-content': 'FitContent', stretch: 'Stretch',
};

/** The translated engine's union type of TrackSize (grid.ts input), the element type of a track-size array. */
const TRACK_SIZE_UNION = 'U_TrackSize_breadth_TrackSize_fitContent_TrackSize_minmax';

/** The Swift type of a translated engine array; a union element is its own name, an alias of the translator's union base class. */
export const swiftEngineArrayType = (elem: string): string => `JsArray<${elem}>`;

/** A typed array of the translated engine: JsArray in Swift, jsArrayOf in Kotlin. */
function engineArray(lang: Lang, elem: string, items: readonly string[]): string {
  return lang === 'swift' ? `${swiftEngineArrayType(elem)}([${items.join(', ')}])` : `jsArrayOf<${elem}>(${items.join(', ')})`;
}

type TrackSizeInput = import('@dragon/layout').TrackSize;
type GridSpanInput = import('@dragon/layout').GridSpan;

function trackSizeValue(lang: Lang, t: TrackSizeInput, str: (s: string) => string): string {
  if (t.kind === 'breadth') return `TrackSize_breadth(${str('breadth')}, ${engineValue(lang, t.breadth)})`;
  if (t.kind === 'minmax') return `TrackSize_minmax(${str('minmax')}, ${engineValue(lang, t.min)}, ${engineValue(lang, t.max)})`;
  return `TrackSize_fitContent(${str('fit-content')}, ${engineValue(lang, t.limit)})`;
}

function gridLineValue(s: import('@dragon/layout').GridLine, str: (s: string) => string): string {
  switch (s.kind) {
    case 'auto':
      return `GridLine_auto(${str('auto')})`;
    case 'line':
      return `GridLine_line(${str('line')}, ${doubleLit(s.n)})`;
    case 'named-line':
      return `GridLine_namedLine(${str('named-line')}, ${doubleLit(s.n)}, ${doubleLit(s.name)})`;
    case 'span':
      return `GridLine_span(${str('span')}, ${doubleLit(s.n)})`;
    case 'named-span':
      return `GridLine_namedSpan(${str('named-span')}, ${doubleLit(s.n)}, ${doubleLit(s.name)})`;
    case 'area':
      return `GridLine_area(${str('area')}, ${doubleLit(s.implicitName)}, ${doubleLit(s.name)})`;
  }
}

function gridSpanValue(lang: Lang, s: GridSpanInput, str: (s: string) => string): string {
  if (s.kind === 'definite') return `GridSpan_definite(${str('definite')}, ${doubleLit(s.start)}, ${doubleLit(s.end)})`;
  if (s.kind === 'auto') return `GridSpan_auto(${str('auto')}, ${doubleLit(s.span)})`;
  if (s.kind === 'start-line') return `GridSpan_startLine(${str('start-line')}, ${doubleLit(s.line)})`;
  if (s.kind === 'end-line') return `GridSpan_endLine(${str('end-line')}, ${doubleLit(s.line)})`;
  return `GridSpan_lines(${str('lines')}, ${gridLineValue(s.start, str)}, ${gridLineValue(s.end, str)})`;
}

/** The multicol field of a LayoutStyle (css-multicol-1; input.ts MulticolStyle), or null. */
function multicolValue(lang: Lang, v: unknown): string {
  if (v === undefined) throw new Error('LayoutStyle.multicol is missing; it is null where unused');
  if (v === null) return lang === 'swift' ? 'nil' : 'null';
  const m = v as import('@dragon/layout').MulticolStyle;
  return `MulticolStyle(${doubleLit(m.count)}, ${engineValue(lang, m.width)})`;
}

/** The textBoxTrim field of a LayoutStyle (css-inline-3 §5.1; input.ts TextBoxTrim), or null. */
function textBoxTrimValue(lang: Lang, v: unknown): string {
  if (v === undefined) throw new Error('LayoutStyle.textBoxTrim is missing; it is null where unused');
  if (v === null) return lang === 'swift' ? 'nil' : 'null';
  const t = v as import('@dragon/layout').TextBoxTrim;
  return `TextBoxTrim(${String(t.start)}, ${String(t.end)}, ${String(t.alphabetic)})`;
}

/** The grid and gridItem fields of a LayoutStyle (css-grid-2; input.ts GridContainerStyle and GridItemStyle), or null. */
function gridValue(lang: Lang, field: 'grid' | 'gridItem', v: unknown, str: (s: string) => string): string {
  if (v === undefined) throw new Error(`LayoutStyle.${field} is missing; it is null where unused`);
  if (v === null) return lang === 'swift' ? 'nil' : 'null';
  if (field === 'gridItem') {
    const g = v as import('@dragon/layout').GridItemStyle;
    return `GridItemStyle(${gridSpanValue(lang, g.column, str)}, ${gridSpanValue(lang, g.row, str)}, ${str(g.justifySelf)})`;
  }
  const g = v as import('@dragon/layout').GridContainerStyle;
  const sizes = (ts: readonly TrackSizeInput[]): string => engineArray(lang, TRACK_SIZE_UNION, ts.map((t) => trackSizeValue(lang, t, str)));
  const reps = (rs: readonly import('@dragon/layout').TrackRepeater[]): string => engineArray(lang, 'TrackRepeater', rs.map((r) => `TrackRepeater(${doubleLit(r.count)}, ${sizes(r.sizes)})`));
  const lines = (ls: readonly number[]): string => engineArray(lang, 'Double', ls.map(doubleLit));
  const autoRepeat = (r: import('@dragon/layout').GridAutoRepeat | null): string => {
    if (r === null) return lang === 'swift' ? 'nil' : 'null';
    const names = engineArray(lang, 'GridLineName', r.lineNames.map((n) => `GridLineName(${lines(n.explicit)}, ${lines(n.repeat)}, ${lines(n.implicit)})`));
    return `GridAutoRepeat(${str(r.type)}, ${doubleLit(r.index)}, ${sizes(r.sizes)}, ${names})`;
  };
  return `GridContainerStyle(${[
    reps(g.templateColumns), reps(g.templateRows), sizes(g.autoColumns), sizes(g.autoRows), doubleLit(g.explicitColumnCount), doubleLit(g.explicitRowCount),
    autoRepeat(g.autoRepeatColumns), autoRepeat(g.autoRepeatRows), str(g.autoFlow), g.dense ? 'true' : 'false', str(g.justifyItems),
  ].join(', ')})`;
}

/** css-anchor-position-1: LayoutStyle.anchor in the translated AnchorStyle's field order (input.ts), null off an anchored box. */
function anchorValue(lang: Lang, v: unknown, str: (s: string) => string): string {
  if (v === undefined) throw new Error('LayoutStyle.anchor is missing; it is null where unused');
  const none = lang === 'swift' ? 'nil' : 'null';
  if (v === null) return none;
  const a = v as import('@dragon/layout').AnchorStyle;
  const edge = (e: import('@dragon/layout').AnchorEdge | null): string => (e === null ? none : `AnchorEdge(${str(e.anchor)}, ${doubleLit(e.fraction)})`);
  const size = (r: import('@dragon/layout').AnchorSizeRef | null): string => (r === null ? none : `AnchorSizeRef(${str(r.anchor)}, ${str(r.axis)})`);
  const area = (r: import('@dragon/layout').PositionArea | null): string =>
    r === null ? none : `PositionArea(${str(r.rowStart)}, ${str(r.rowEnd)}, ${str(r.columnStart)}, ${str(r.columnEnd)})`;
  const option = (o: import('@dragon/layout').AnchorOption): string =>
    `AnchorOption(${[
      area(o.area), ...[o.top, o.right, o.bottom, o.left].map((x) => engineValue(lang, x)), ...[o.topAnchor, o.rightAnchor, o.bottomAnchor, o.leftAnchor].map(edge),
      ...[o.marginTop, o.marginRight, o.marginBottom, o.marginLeft, o.width, o.height, o.minWidth, o.minHeight, o.maxWidth, o.maxHeight].map((x) => engineValue(lang, x)),
      ...[o.widthAnchor, o.heightAnchor, o.minWidthAnchor, o.minHeightAnchor, o.maxWidthAnchor, o.maxHeightAnchor].map(size), str(o.justifySelf), str(o.alignSelf),
    ].join(', ')})`;
  return `AnchorStyle(${a.anchor === null ? none : str(a.anchor)}, ${engineArray(lang, 'AnchorOption', a.options.map(option))}, ${str(a.order)})`;
}

/** The translated union of CalcExpr (V2 of the value model), named by the translator's unionName: its members' names pass 200 characters. */
export const CALC_UNION = 'U_9401aca002e22fe7';

export const CALC_LISTS: Readonly<Record<string, string>> = { sum: 'CalcSum', product: 'CalcProduct', min: 'CalcMin', max: 'CalcMax' };

/** The translated classes of the AspectRatioValue members with parts (input.ts); auto is the shared Auto class. */
const RATIO_CLASSES: Readonly<Record<string, string>> = { ratio: 'AspectRatioValue_ratio', 'auto-ratio': 'AspectRatioValue_autoRatio' };

/** The translated classes of the TextWrapStyle members with a zoom (input.ts); auto is the shared Auto class. */
const WRAP_STYLE_CLASSES: Readonly<Record<string, string>> = { balance: 'TextWrapStyle_balance', pretty: 'TextWrapStyle_pretty' };

/** A LengthCalc or a CalcExpr node that is not a plain value, as a constructor call; null for any other value. */
function calcValue(lang: Lang, o: Record<string, unknown>): string | null {
  const str = (s: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, s)})` : stringLit(lang, s));
  const kind = o['kind'] as string;
  const e = (x: unknown): string => engineValue(lang, x);
  const list = CALC_LISTS[kind];
  if (list !== undefined) {
    const terms = (o['terms'] as unknown[]).map(e);
    return `${list}(${str(kind)}, ${engineArray(lang, CALC_UNION, terms)})`;
  }
  switch (kind) {
    case 'calc':
      return `LengthCalc(${str(kind)}, ${e(o['expr'])}, ${str(o['range'] as string)})`;
    case 'viewport':
      return `ViewportLength(${str(kind)}, ${doubleLit(o['value'] as number)}, ${str(o['axis'] as string)}, ${str(o['size'] as string)})`;
    case 'em':
      return `EmLength(${str(kind)}, ${doubleLit(o['value'] as number)}, ${e(o['fontSize'])})`;
    case 'rem':
      return `RootFontLength(${str(kind)}, ${doubleLit(o['value'] as number)})`;
    case 'font-metric':
      return `FontMetricLength(${str(kind)}, ${doubleLit(o['value'] as number)}, ${str(o['metric'] as string)}, ${fontSpecValue(lang, o['font'] as FontSpec)})`;
    case 'lh':
      return `LineHeightLength(${str(kind)}, ${doubleLit(o['value'] as number)}, ${fontSpecValue(lang, o['font'] as FontSpec)}, ${lineHeightValue(lang, o['lineHeight'])})`;
    case 'env':
      return `EnvLength(${str(kind)}, ${doubleLit(o['value'] as number)}, ${str(o['side'] as string)})`;
    case 'font-percent':
      return `FontPercent(${str(kind)}, ${doubleLit(o['value'] as number)}, ${e(o['parent'])})`;
    case 'font-calc':
      return `FontCalc(${str(kind)}, ${e(o['expr'])}, ${e(o['parent'])})`;
    case 'invert':
      return `CalcInvert(${str(kind)}, ${e(o['term'])})`;
    case 'clamp':
      return `CalcClamp(${str(kind)}, ${e(o['min'])}, ${e(o['value'])}, ${e(o['max'])})`;
    case 'pixels-and-percent':
      return `PixelsAndPercent(${str(kind)}, ${doubleLit(o['pixels'] as number)}, ${doubleLit(o['percent'] as number)}, ${String(o['explicitPixels'])}, ${String(o['explicitPercent'])})`;
    default:
      return null;
  }
}

/** A typed engine value as a constructor call of the translated engine. */
function engineValue(lang: Lang, v: unknown): string {
  const str = (s: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, s)})` : stringLit(lang, s));
  if (typeof v === 'string') return str(v);
  if (typeof v === 'number') return doubleLit(v);
  if (typeof v === 'boolean') return String(v);
  const calc = calcValue(lang, v as Record<string, unknown>);
  if (calc !== null) return calc;
  const r = v as { kind: string; width?: number; height?: number };
  const ratio = RATIO_CLASSES[r.kind];
  if (ratio !== undefined) {
    if (typeof r.width !== 'number' || typeof r.height !== 'number') throw new Error(`aspect ratio ${JSON.stringify(v)} lacks its parts`);
    return `${ratio}(${str(r.kind)}, ${doubleLit(r.width)}, ${doubleLit(r.height)})`;
  }
  const w = v as { kind: string; zoom?: number };
  const wrap = WRAP_STYLE_CLASSES[w.kind];
  if (wrap !== undefined) {
    if (typeof w.zoom !== 'number') throw new Error(`text-wrap-style ${JSON.stringify(v)} lacks its zoom`);
    return `${wrap}(${str(w.kind)}, ${doubleLit(w.zoom)})`;
  }
  const o = v as { kind: string; value?: number | string };
  if (o.kind === 'keyword') return `VerticalAlignKeywordValue(${str('keyword')}, ${str(o.value as string)})`;
  const cls = VALUE_CLASSES[o.kind];
  if (cls === undefined) throw new Error(`no engine class for value kind ${o.kind}`);
  return o.value === undefined ? `${cls}(${str(o.kind)})` : `${cls}(${str(o.kind)}, ${doubleLit(o.value as number)})`;
}

/** A line height as a constructor call: a calculated one is the engine's LineHeightCalc, whose range is non-negative. */
function lineHeightValue(lang: Lang, v: unknown): string {
  const o = v as { kind: string; expr?: unknown };
  if (o.kind !== 'calc') return engineValue(lang, v);
  const str = (x: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, x)})` : stringLit(lang, x));
  return `LineHeightCalc(${str('calc')}, ${engineValue(lang, o.expr)}, ${str('non-negative')})`;
}

/** A text run's font as a constructor call: family, the reference computed size, the specified size expression, absolute or not. */
function variantNumericValue(lang: Lang, v: VariantNumeric): string {
  const str = (x: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, x)})` : stringLit(lang, x));
  return `VariantNumeric(${str(v.figure)}, ${str(v.spacing)}, ${str(v.fraction)}, ${String(v.ordinal)}, ${String(v.slashedZero)})`;
}

function fontSpecValue(lang: Lang, f: FontSpec): string {
  const str = (x: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, x)})` : stringLit(lang, x));
  return `FontSpec(${str(f.family)}, ${doubleLit(f.size)}, ${engineValue(lang, f.specifiedSize)}, ${String(f.absoluteSize)})`;
}

/**
 * The environment arguments of a case's LayoutInput, as explicit literals of the reference environment (V2a; hosts read the real
 * environment in V2b): every viewport unit reads the case viewport, no safe area, and the program's root font size.
 */
export function environmentArgs(lang: Lang, viewport: { readonly width: number; readonly height: number }, rootFontSize: number): string {
  const v = `Viewport(${doubleLit(viewport.width)}, ${doubleLit(viewport.height)})`;
  return `ViewportUnitSizes(${v}, ${v}, ${v}), SafeAreaInsets(0.0, 0.0, 0.0, 0.0), ${lang === 'swift' ? 'nil' : 'null'}, ${doubleLit(rootFontSize)}`;
}

/** The translated union of a box's children (LayoutBox | ControlBox | TextLeaf | ReplacedLeaf). */
const CHILDREN_UNION = 'U_ControlBox_InlineBox_LayoutBox_LineBreak_ReplacedLeaf_TextLeaf';
/** The translated union of an inline box's children (InlineBox | LineBreak | TextLeaf). */
const INLINE_UNION = 'U_InlineBox_LineBreak_TextLeaf';

/** Every engine class field the device cases fill with an engine array, and the element type the emitter names for it. */
export const ENGINE_ARRAY_FIELDS: readonly { readonly cls: string; readonly field: string; readonly elem: string }[] = [
  ...Object.values(CALC_LISTS).map((cls) => ({ cls, field: 'terms', elem: CALC_UNION })),
  { cls: 'TrackRepeater', field: 'sizes', elem: TRACK_SIZE_UNION },
  { cls: 'GridAutoRepeat', field: 'sizes', elem: TRACK_SIZE_UNION },
  { cls: 'AnchorStyle', field: 'options', elem: 'AnchorOption' },
  { cls: 'ControlKind_selectMenulist', field: 'options', elem: 'TextLeaf' },
  { cls: 'LayoutBox', field: 'children', elem: CHILDREN_UNION },
  { cls: 'ControlBox', field: 'children', elem: CHILDREN_UNION },
  { cls: 'InlineBox', field: 'children', elem: INLINE_UNION },
];

/**
 * MQ-R1 (T067 R5, R6): environmentArgs with the viewport the state machine holds (the media root's CSS size, in the generated
 * variables named), so a size change lays out again with the new viewport units. The small, large and dynamic sizes equal it, as decided.
 */
export function liveEnvironmentArgs(lang: Lang, width: string, height: string, rootFontSize: number): string {
  const v = `Viewport(${width}, ${height})`;
  return `ViewportUnitSizes(${v}, ${v}, ${v}), SafeAreaInsets(0.0, 0.0, 0.0, 0.0), ${lang === 'swift' ? 'nil' : 'null'}, ${doubleLit(rootFontSize)}`;
}

/**
 * Functions that build a LayoutInput with the translated engine's typed constructors (no JSON, no CSS): one small function per box,
 * which builds its style, its text leaves and calls its child boxes' functions. Returns the declarations and the root call.
 */
export function inputFunctions(lang: Lang, root: import('@dragon/layout').LayoutBox, prefix: string): { readonly decls: readonly string[]; readonly root: string } {
  const decls: string[] = [];
  let n = 0;
  const str = (s: string): string => (lang === 'swift' ? `JsString(${stringLit(lang, s)})` : stringLit(lang, s));
  const fieldValue = (st: import('@dragon/layout').LayoutStyle, f: (typeof STYLE_FIELDS)[number]): string => {
    const v = (st as unknown as Record<string, unknown>)[f];
    if (f === 'multicol') return multicolValue(lang, v);
    if (f === 'textBoxTrim') return textBoxTrimValue(lang, v);
    if (f === 'anchor') return anchorValue(lang, v, str);
    if (f === 'zoom') return engineArray(lang, 'Double', (v as readonly number[]).map(doubleLit));
    return f === 'grid' || f === 'gridItem' ? gridValue(lang, f, v, str) : engineValue(lang, v);
  };
  const styleOf = (st: import('@dragon/layout').LayoutStyle): string => `LayoutStyle(${STYLE_FIELDS.map((f) => fieldValue(st, f)).join(', ')})`;
  // A replaced leaf (input.ts ReplacedLeaf): its natural size is NaturalSizeValue_image, NaturalSizeValue_none or (REPL-r1) NaturalSizeValue_runtime.
  const replaced = (c: import('@dragon/layout').ReplacedLeaf): string => {
    const natural = c.natural.kind === 'image' ? `NaturalSizeValue_image(${str('image')}, ${doubleLit(c.natural.width)}, ${doubleLit(c.natural.height)})` : c.natural.kind === 'runtime' ? `NaturalSizeValue_runtime(${str('runtime')})` : c.natural.kind === 'followed' ? `NaturalSizeValue_followed(${str('followed')}, ${doubleLit(c.natural.width)}, ${doubleLit(c.natural.height)})` : `NaturalSizeValue_none(${str('none')})`;
    return `ReplacedLeaf(${str('replaced')}, ${str(c.id)}, ${styleOf(c.style)}, ${natural}, ${doubleLit(c.defaultWidth)}, ${doubleLit(c.defaultHeight)}, ${str(c.objectFit)}, ${engineValue(lang, c.objectPositionX)}, ${engineValue(lang, c.objectPositionY)})`;
  };
  const list = (union: string, items: readonly string[]): string => engineArray(lang, union, items);
  const inline = (c: import('@dragon/layout').InlineChild): string => {
    if (c.kind === 'text') return `TextLeaf(${str('text')}, ${str(c.id)}, ${str(c.text)}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)}, ${str(c.whiteSpaceCollapse)}, ${str(c.textWrapMode)}, ${engineValue(lang, c.letterSpacing)}, ${engineValue(lang, c.wordSpacing)}, ${str(c.overflowWrap)}, ${str(c.wordBreak)}, ${String(c.smallCaps)}, ${variantNumericValue(lang, c.variantNumeric)})`;
    if (c.kind === 'br') return `LineBreak(${str('br')}, ${str(c.id)}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)})`;
    return `InlineBox(${str('inline')}, ${str(c.id)}, ${styleOf(c.style)}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)}, ${list(INLINE_UNION, c.children.map(inline))})`;
  };
  const none = lang === 'swift' ? 'nil' : 'null';
  // GEN-c: a list item's marker in the translated ListMarker's field order (input.ts): id, kind, symbol, text, font, lineHeight.
  const marker = (m: import('@dragon/layout').ListMarker | null): string =>
    m === null ? none : `ListMarker(${str(m.id)}, ${str(m.kind)}, ${m.symbol === null ? none : str(m.symbol)}, ${m.text === null ? none : str(m.text)}, ${fontSpecValue(lang, m.font)}, ${lineHeightValue(lang, m.lineHeight)})`;
  // A control box's facts (input.ts ControlKind), in the translated ControlKind_<kind> types; a new kind fails to compile here.
  const controlKind = (c: import('@dragon/layout').ControlKind): string => {
    switch (c.kind) {
      case 'range': return `ControlKind_range(${str('range')}, ${doubleLit(c.defaultInlineSize)})`;
      case 'slider-thumb': return `ControlKind_sliderThumb(${str('slider-thumb')}, ${doubleLit(c.ratio)})`;
      case 'button-block': return `ControlKind_buttonBlock(${str('button-block')})`;
      case 'button-flex': return `ControlKind_buttonFlex(${str('button-flex')})`;
      case 'text-field': return `ControlKind_textField(${str('text-field')}, ${doubleLit(c.size)}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)}, ${str(c.avgChar)}, ${c.cancelButton === null ? none : `CancelButton(${doubleLit(c.cancelButton.marginStart)}, ${doubleLit(c.cancelButton.marginEnd)})`})`;
      case 'text-area': return `ControlKind_textArea(${str('text-area')}, ${doubleLit(c.cols)}, ${doubleLit(c.rows)}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)}, ${str(c.avgChar)}, ${doubleLit(c.scrollbarInline)}, ${doubleLit(c.scrollbarBlock)})`;
      case 'text-editor': return `ControlKind_textEditor(${str('text-editor')})`;
      case 'text-placeholder': return `ControlKind_textPlaceholder(${str('text-placeholder')})`;
      case 'fieldset': return `ControlKind_fieldset(${str('fieldset')})`;
      case 'legend': return `ControlKind_legend(${str('legend')})`;
      case 'theme-leaf': return `ControlKind_themeLeaf(${str('theme-leaf')})`;
      case 'select-menulist': return `ControlKind_selectMenulist(${str('select-menulist')}, ${fontSpecValue(lang, c.font)}, ${lineHeightValue(lang, c.lineHeight)}, ${doubleLit(c.arrowWidth)}, ${engineArray(lang, 'TextLeaf', c.options.map(inline))})`;
      case 'select-inner': return `ControlKind_selectInner(${str('select-inner')})`;
      default: {
        const unknown: never = c;
        throw new Error(`a control kind the native input does not write: ${JSON.stringify(unknown)}`);
      }
    }
  };
  const visit = (b: import('@dragon/layout').LayoutBox | import('@dragon/layout').ControlBox): string => {
    const name = `${prefix}Box${n++}`;
    const kids = b.children.map((c) => (c.kind === 'box' || c.kind === 'control' ? `${visit(c)}()` : c.kind === 'replaced' ? replaced(c) : inline(c)));
    const strut = b.strut === null ? (lang === 'swift' ? 'nil' : 'null') : `LineStrut(${fontSpecValue(lang, b.strut.font)}, ${lineHeightValue(lang, b.strut.lineHeight)})`;
    const style = styleOf(b.style);
    const arr = list(CHILDREN_UNION, kids);
    const type = b.kind === 'control' ? 'ControlBox' : 'LayoutBox';
    const body = b.kind === 'control'
      ? `ControlBox(${str('control')}, ${str(b.id)}, ${str(b.boxType)}, ${style}, ${controlKind(b.control)}, ${strut}, ${arr})`
      : `LayoutBox(${str('box')}, ${str(b.id)}, ${str(b.boxType)}, ${style}, ${strut}, ${marker(b.marker)}, ${arr})`;
    decls.push(lang === 'swift' ? `private func ${name}() -> ${type} {\n  return ${body}\n}` : `private fun ${name}(): ${type} =\n  ${body}`);
    return name;
  };
  const r = visit(root);
  return { decls, root: `${r}()` };
}

/** Splits statements into chunks of at most size, so no generated function grows past what the optimisers handle quickly. */
export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
