// The generated state runtime (notes/T047-runtime-spec.md RT-1, SELD-R1a): the support machine every state program runs on, one
// source file per state program with its base nodes, deltas, layout variants and typed setters, the case-script cases the device
// lanes run, and the web attribute program. A setter moves the node records the old and new deltas touch and lays out again only
// when the engine input variant changes. On screen, a DragonStateMount rebuilds the Dragon views from the live records after every
// committed setter and lays them out, since DragonTree (a support file other packages share) builds and lays out in one pass; the
// case scripts run through a mount, so the device lanes judge exactly that path. Nothing here parses CSS or matches selectors.
import type { Rgba8 } from '../../css/color.ts';
import type { NativeBackend, ProgramNode } from '../../lower/native-program.ts';
import { PROGRAM_VERSIONS } from '../../lower/native-program.ts';
import type { StateDelta, StateFaults, StateProgram } from '../../lower/state-program.ts';
import { NO_STATE_FAULTS } from '../../lower/state-program.ts';
import type { GeneratedFile, Scalar } from '../../types.ts';
import type { AnimTables, rtBand } from '@dragon/layout';
import { BAND_KEY } from '../../lower/band-program.ts';
import { doubleLit, inputFunctions, liveEnvironmentArgs, stringLit } from '../native-support.ts';
import { animTablesLit } from './anim.ts';
import { radiusLengthLit } from '../paint/radius.ts';
import { clipPathInsets } from '../paint/clip.ts';
import { bandTableLit } from './media.ts';

export const STATE_RUNTIME_VERSION = 'dragon.runtime-state/1';

/** One step of a case script (T047 §3.3 item 4). tap is a point in LU (1/64 px); the device runs it once the hit runtime is emitted. */
export type ScriptStep =
  | { readonly kind: 'set'; readonly state: string; readonly value: Scalar }
  | { readonly kind: 'advance'; readonly ms: number }
  | { readonly kind: 'tap'; readonly x: number; readonly y: number }
  /** MQ-R1 (T067 R7 (a)): the media root's new size in CSS px; the mount's root observes it and the machine moves the band. */
  | { readonly kind: 'resize'; readonly width: number; readonly height: number }
  /**
   * MQ-R2 (T067 R9): new device readings, injected exactly: a touch screen's or a desktop mouse's pointer and hover readings, the
   * reduced-motion setting, or the colour scheme. Injected readings stay until the script ends; the platform's own changes no
   * longer reach the machine.
   */
  | { readonly kind: 'env'; readonly reading: 'pointer'; readonly value: 'touch' | 'desktop' }
  | { readonly kind: 'env'; readonly reading: 'motion'; readonly value: 'reduce' | 'no-preference' }
  | { readonly kind: 'env'; readonly reading: 'scheme'; readonly value: 'light' | 'dark' }
  /** Every pointer and hover reading at once (a touch screen with a mouse, no pointer at all...), as Chrome's --blink-settings set them. */
  | { readonly kind: 'env'; readonly reading: 'pointers'; readonly value: PointerReadings }
  | { readonly kind: 'dump' };

/** The pointer and hover readings of a device (media/evaluate.ts MediaDevice without the scale and motion setting). */
export type PointerReadings = {
  readonly pointer: 'none' | 'coarse' | 'fine';
  readonly anyPointer: readonly ('coarse' | 'fine')[];
  readonly hover: 'none' | 'hover';
  readonly anyHover: 'none' | 'hover';
};

/** env(2, bits)'s bits: the primary pointer (0 none, 1 coarse, 2 fine), then hover, any coarse, any fine and any hover, one bit each. */
export function pointerBits(p: PointerReadings): number {
  const anyCoarse = p.anyPointer.includes('coarse');
  const anyFine = p.anyPointer.includes('fine');
  if (p.anyPointer.some((k) => k !== 'coarse' && k !== 'fine')) throw new StateEmitError(`pointer readings ${JSON.stringify(p)}: any-pointer is coarse and fine only`);
  if (p.pointer === 'none' ? anyCoarse || anyFine : !p.anyPointer.includes(p.pointer)) throw new StateEmitError(`pointer readings ${JSON.stringify(p)}: the primary pointer is not one of the pointers present`);
  if (p.hover === 'hover' && p.anyHover !== 'hover') throw new StateEmitError(`pointer readings ${JSON.stringify(p)}: the primary pointer hovers but no pointer does`);
  return ({ none: 0, coarse: 1, fine: 2 } as const)[p.pointer] | (p.hover === 'hover' ? 4 : 0) | (anyCoarse ? 8 : 0) | (anyFine ? 16 : 0) | (p.anyHover === 'hover' ? 32 : 0);
}

/**
 * One case script as a device case: its id, steps and the expected-dump digests of the assignment it ends in. MQ-R1: start is the
 * media root's size when the script starts and viewport the size it ends at (the program's viewport for both when absent).
 */
export type ScriptCase = {
  readonly id: string;
  readonly steps: readonly ScriptStep[];
  readonly expectedDigests: readonly { readonly dpr: number; readonly sha256: string }[];
  readonly start?: { readonly width: number; readonly height: number };
  readonly viewport?: { readonly width: number; readonly height: number };
};

/** One state program as the emitter sees it. */
export type StateEmit = {
  readonly id: string;
  /** The generated symbols' name (dragon<name>States, Dragon<name>States, the file Dragon<name>States); else they are numbered by position. */
  readonly name?: string;
  readonly fixture: string;
  readonly direction: 'ltr' | 'rtl';
  readonly compilerDigest: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly program: StateProgram;
  readonly scripts: readonly ScriptCase[];
  /** MQ-R1: the band table of a band program (one with env#band); absent for a program of one band. */
  readonly band?: rtBand.BandTable;
  /** ANIM-b1: the program's animation tables (lower/anim-program.ts animTablesOf), one entry per assignment; absent without animations. */
  readonly anim?: AnimTables;
};

export class StateEmitError extends Error {}

/** A domain value's key: its JSON text, which tells 1, "1" and true apart. */
export const valueKey = (v: Scalar): string => JSON.stringify(v);

// ---------------------------------------------------------------- support sources

// A function, not a constant: emit/native-support.ts reads it while this module may still be initialising (import cycle).
function swiftSupportText(): string {
  return String.raw`import UIKit

/// One write of a state node in UIKit vocabulary: exactly what the uikit case emitter writes for the program write.
public enum DragonStateWrite {
  case background(DragonRGBA8)
  case borderStyles([String])
  case borderColors([DragonRGBA8])
  case clip
  case clipPath([Double])
  case clipText
  case paintOrder(String, Int, Int)
  case radii([RadiusLength])
  case text(String, String, DragonRGBA8)
  case syntheticBold([Double], [Double])
  case image(String, Double, Double, String, Bool)
  case visibility(String, Bool)
}

/// One node record of a state program.
public struct DragonStateNode {
  public let id: String
  public let parent: String?
  public let kind: String
  public let writes: [DragonStateWrite]
  public init(_ id: String, _ parent: String?, _ kind: String, _ writes: [DragonStateWrite]) { self.id = id; self.parent = parent; self.kind = kind; self.writes = writes }
}

/// One assignment's delta over the base: removed node ids, changed or added node records, the order when it differs, the variant.
public struct DragonStateDelta {
  public let removed: [String]
  public let changed: [DragonStateNode]
  public let order: [String]?
  public let variant: Int
  public init(_ removed: [String], _ changed: [DragonStateNode], _ order: [String]?, _ variant: Int) { self.removed = removed; self.changed = changed; self.order = order; self.variant = variant }
}

/// One case-script step: set state s to its v-th domain value, advance the virtual clock, resize the media root (CSS px), inject
/// device readings (MQ-R2: env(0, v) the pointer, v 0 a desktop mouse and 1 a touch screen; env(1, v) reduced motion, v 1 reduce;
/// env(2, bits) every pointer and hover reading, DragonReadings.pointers; env(3, v) the colour scheme, v 1 dark), or mark the dump.
public enum DragonScriptStep {
  case set(Int, Int)
  case advance(Double)
  case resize(Double, Double)
  case env(Int, Int)
  case dump
}

/// The finite-state runtime of one state program.
public final class DragonStateMachine {
  public let states: [String]
  public let domains: [[String]]
  private let base: [DragonStateNode]
  private var baseById: [String: DragonStateNode] = [:]
  private let deltas: [DragonStateDelta]
  private let next: [[[Int]]]
  private let variants: [(Double, Double, Double) -> LayoutInput]
  private let skipRelayout: Bool
  /// MQ-R1: the band table and env#band state of a band program; nil for a program of one band.
  public let band: DragonBandBinding?
  /// The band of the current assignment, and the viewport (CSS px) the engine lays out at: the media root's size.
  public private(set) var bandIndex: Int
  public private(set) var viewport: (Double, Double)
  /// MQ-R2: the device readings the band lookup answers the device atoms from, and the media root's size in whole device px and
  /// its scale, which a readings change looks the band up at.
  public var readings = DragonReadings.desktop
  private var sizePx: (Double, Double) = (0, 0)
  private var scale: Double = 0
  private let anim: AnimTables?
  private let initialAssignment: Int
  private var animatorMeasurer: TextMeasurer?
  /// css-env-1 env(safe-area-inset-*): the mount's measured insets in CSS px, which every engine input the machine lays out or
  /// animates from carries in place of its compile-time zeros (setSafeArea).
  public private(set) var safeArea = SafeAreaInsets(0.0, 0.0, 0.0, 0.0)
  public let clock = DragonVirtualClock()
  /// ANIM-b1: the animator over the program's animation tables, started by the mount (nil without tables).
  public private(set) var animator: DragonAnimator?
  /// Called after every clock step that moved an animator; a DragonStateMount uses it to render the new frame.
  public var onFrame: (() -> Void)?
  public private(set) var current: Int
  public private(set) var laidOut: Int
  /// Called after every committed setter; a DragonStateMount uses it to rebuild and lay out the views on screen.
  public var onChange: (() -> Void)?
  private var nodes: [String: DragonStateNode] = [:]
  private var order: [String] = []

  public init(states: [String], domains: [[String]], base: [DragonStateNode], deltas: [DragonStateDelta], next: [[[Int]]], initial: Int, variants: [(Double, Double, Double) -> LayoutInput], skipRelayout: Bool, viewport: (Double, Double), band: DragonBandBinding?, initialBand: Int, anim: AnimTables? = nil) {
    self.states = states; self.domains = domains; self.base = base; self.deltas = deltas; self.next = next; self.variants = variants; self.skipRelayout = skipRelayout
    self.viewport = viewport; self.band = band; self.bandIndex = initialBand
    self.anim = anim; initialAssignment = initial
    if let b = band, b.table.bands.items.count != domains[b.state].count { fatalError("dragon: the band table has \(b.table.bands.items.count) bands, env#band \(domains[b.state].count) values") }
    current = initial
    laidOut = deltas[initial].variant
    for n in base { baseById[n.id] = n }
    let d = deltas[initial]
    let removed = Set(d.removed)
    for n in base where !removed.contains(n.id) { nodes[n.id] = n }
    for n in d.changed { nodes[n.id] = n }
    order = d.order ?? base.map { $0.id }.filter { nodes[$0] != nil }
  }

  /// Sets state s to its v-th domain value; an index out of range or an unreachable result fails before any change.
  public func set(_ s: Int, _ v: Int) {
    if s < 0 || s >= states.count { fatalError("dragon: no state \(s) (\(states.count) states)") }
    if v < 0 || v >= domains[s].count { fatalError("dragon: \(states[s]): value \(v) is outside the domain \(domains[s])") }
    let to = next[current][s][v]
    if to < 0 { fatalError("dragon: \(states[s]) = \(domains[s][v]) is unreachable from assignment \(current)") }
    let from = deltas[current]
    let d = deltas[to]
    var touched = Set(from.removed)
    for n in from.changed { touched.insert(n.id) }
    for id in d.removed { touched.insert(id) }
    for n in d.changed { touched.insert(n.id) }
    let removed = Set(d.removed)
    var changed: [String: DragonStateNode] = [:]
    for n in d.changed { changed[n.id] = n }
    for id in touched { nodes[id] = removed.contains(id) ? nil : (changed[id] ?? baseById[id]) }
    order = d.order ?? base.map { $0.id }.filter { nodes[$0] != nil }
    if !skipRelayout && d.variant != laidOut { laidOut = d.variant }
    current = to
    // ANIM-b1 R4: one style change event per setter call.
    animator?.event(to)
    onChange?()
  }

  /// ANIM-b1: starts the animator at the current assignment, with every assignment's input resolved at scale 1 and the current viewport by measurer (R14).
  public func startAnimator(_ measurer: TextMeasurer) {
    guard let t = anim, animator == nil else { return }
    animatorMeasurer = measurer
    animator = DragonAnimator(tables: t, inputs: animatorInputs(measurer), initial: initialAssignment, current: current)
  }

  /// Every assignment's engine input resolved at scale 1 and the current viewport: where the animator reads length endpoints.
  private func animatorInputs(_ measurer: TextMeasurer) -> [LayoutInput] {
    return deltas.map { d -> LayoutInput in
      do { return try environment_resolveEnvironment(laid(d.variant, 1), block_NO_ENGINE_FAULTS, measurer) } catch { fatalError("dragon: the animator inputs: \(error)") }
    }
  }

  /// Variant v's engine input at dpr and the current viewport, with the measured insets.
  private func laid(_ v: Int, _ dpr: Double) -> LayoutInput {
    return dragonWithTitlebarArea(dragonWithSafeArea(variants[v](dpr, viewport.0, viewport.1), safeArea), titlebarArea)
  }

  /// css-env-1: takes the mount's measured insets. Returns whether they differed, so the mount renders again. The animator keeps
  /// the inputs it started with: native refuses animating a value that reads env() (refuseAnimatedSafeAreaInsets), so none of its
  /// endpoints depends on the insets.
  @discardableResult public func setSafeArea(_ s: SafeAreaInsets) -> Bool {
    if dragonSameInsets(s, safeArea) { return false }
    safeArea = s
    return true
  }

  /// env(titlebar-area-*): the host's titlebar area in CSS px, or nil for none, where each name takes its fallback.
  public private(set) var titlebarArea: TitlebarArea? = nil

  /// env(titlebar-area-*): takes the host's titlebar area. Returns whether it differed, so the mount renders again; the animator's
  /// inputs stay, as for the insets (refuseAnimatedSafeAreaInsets refuses animating any env() value).
  @discardableResult public func setTitlebarArea(_ t: TitlebarArea?) -> Bool {
    if dragonSameTitlebarArea(t, titlebarArea) { return false }
    titlebarArea = t
    return true
  }

  /// The clock step (R2): the virtual clock and every running transition and animation move by ms.
  public func advance(_ ms: Double) {
    clock.advance(ms)
    guard let a = animator else { return }
    a.advance(ms)
    onFrame?()
  }

  /// Sets a state by key to a domain value by key (the case scripts' untyped path); an unknown key fails.
  public func set(state: String, value: String) {
    guard let s = states.firstIndex(of: state) else { fatalError("dragon: no state \(state); the states are \(states)") }
    guard let v = domains[s].firstIndex(of: value) else { fatalError("dragon: \(state): \(value) is not in the domain \(domains[s])") }
    set(s, v)
  }

  /// Builds the Dragon views of the live node records, writing each as the case emitter does.
  public func build(_ t: DragonTree) {
    for id in order {
      guard let n = nodes[id] else { fatalError("dragon: the state runtime orders \(id), which it does not hold") }
      if n.kind == "text" {
        let v = t.textNode(n.id, parent: n.parent, kind: n.kind)
        for w in n.writes {
          switch w {
          case let .text(s, family, color):
            // ANIM-b1 R9: a text run draws its element's animated colour.
            v.dragonSetText(s, family: family, color: n.parent.flatMap { animator?.color($0, "color") } ?? color)
          case let .syntheticBold(keys, values): v.dragonSetSyntheticBold(keys: keys, values: values)
          default: fatalError("dragon: text \(n.id) holds a box write")
          }
        }
        continue
      }
      let v = t.boxNode(n.id, parent: n.parent, kind: n.kind)
      for w in n.writes {
        switch w {
        case .background(let c): dragonBackground(v, animator?.color(n.id, "background-color") ?? c)
        case .borderStyles(let s): v.dragonBorderStyles = s
        case .borderColors(let c): v.dragonBorderColors = dragonAnimatedSides(animator, n.id, c)
        case .clip: v.dragonEnableClip()
        case .clipPath(let insets): dragonSetClipPath(v, insets)
        case .clipText: dragonClipText(v)
        case .paintOrder(let host, let bucket, let rank): dragonSetPaintOrder(t, v, host, bucket, rank)
        case .radii(let lengths): dragonSetRadii(v, lengths)
        case let .image(data, width, height, fit, pixelated):
          v.dragonSetImage(data, width: width, height: height, fit: fit)
          if pixelated { v.dragonSetImagePixelated() }
        case let .visibility(value, canvas): dragonVisibility(v, value, canvas)
        case .text, .syntheticBold: fatalError("dragon: box \(n.id) holds a text write")
        }
      }
      // ANIM-b2: a node whose transform animates takes the frame's through the view's transform writer.
      if let w = animator?.transform(n.id) { v.dragonSetTransform(w.ops.items, w.origin) }
    }
  }

  /// The engine input last laid out, at the current viewport, with the animator's frame lengths patched in (R16).
  public func input(_ dpr: Double) -> LayoutInput {
    let i = laid(laidOut, dpr)
    return animator?.patch(i) ?? i
  }

  /// MQ-R1 (T067 R5): one size change of the media root: its whole device px pick the band, its CSS px are the viewport. The new
  /// band first, through env#band's delta when it changes (whose setter lays out once), else one layout at the new size.
  /// A running animator re-resolves its length endpoints at the new size, in that same style change event (Chrome's restyle).
  public func resize(_ widthPx: Double, _ heightPx: Double, css: (Double, Double), scale: Double) {
    sizePx = (widthPx, heightPx)
    self.scale = scale
    let moved = css != viewport
    viewport = css
    if moved, let a = animator, let m = animatorMeasurer { a.stage(animatorInputs(m)) }
    if let b = band {
      let to = dragonBandAt(b, widthPx, heightPx, scale, readings)
      if to != bandIndex {
        bandIndex = to
        set(b.state, to)
        return
      }
    }
    // R4: a size change is a style change event of its own, in the same assignment.
    if moved { animator?.event(current) }
    onChange?()
  }

  /// MQ-R2 (T067 R9): new device readings: the band of the root on them, through env#band's delta when it moves (whose setter lays
  /// out once); the same band needs no layout, as the viewport has not changed.
  public func setReadings(_ r: DragonReadings) {
    readings = r
    guard let b = band, scale > 0 else { return }
    let to = dragonBandAt(b, sizePx.0, sizePx.1, scale, readings)
    if to != bandIndex {
      bandIndex = to
      set(b.state, to)
    }
  }
}

/// The border colours of a box with the animator's frame colours of its sides (R9 currentcolor sides included).
func dragonAnimatedSides(_ a: DragonAnimator?, _ id: String, _ c: [DragonRGBA8]) -> [DragonRGBA8] {
  guard let a = a else { return c }
  let sides = ["border-top-color", "border-right-color", "border-bottom-color", "border-left-color"]
  return c.enumerated().map { (i, x) in a.color(id, sides[i]) ?? x }
}

/// A state machine on screen: the Dragon views of its live records, laid out with the engine input it last laid out, in a stage.
/// Every committed setter rebuilds the views from the records, lays them out and swaps them in for the previous ones, so a typed
/// setter call changes what is on screen.
public final class DragonStateMount {
  public let machine: DragonStateMachine
  private var shown = DragonTree()
  public private(set) var renders = 0
  /// MQ-R1: the Dragon root view the tree is laid out in; its own size is the environment (T067 R6).
  public let media: DragonMediaRoot
  private let stage: UIView
  private let measurer: TextMeasurer
  private let scale: Double
  private let bridge: DragonBridge
  private var stale = false
  private var driver: DragonDisplayDriver?
  private let probe: DragonSafeAreaProbe

  /// MQ-R2: the platform readings' observer, and whether a script injected its own (the platform then no longer reaches the machine).
  private var observer: DragonReadingsObserver?
  public private(set) var injected = false

  /// size: the media root's size in CSS px; the machine takes the platform's readings and the band of the size before the first
  /// render. display: drive the animator from the display (CADisplayLink) while it is busy; off for the lanes, whose clock is the script's.
  public init(machine: DragonStateMachine, stage: UIView, measurer: TextMeasurer, scale: Double, bridge: DragonBridge, size: (Double, Double), display: Bool = false) {
    self.machine = machine; self.stage = stage; self.measurer = measurer; self.scale = scale; self.bridge = bridge
    media = DragonMediaRoot(scale: scale)
    stage.addSubview(media)
    // The colour scheme is the root's own trait collection, which it takes from the stage once it is in the hierarchy.
    machine.readings = DragonReadings.platform(media)
    media.frame = CGRect(x: 0, y: 0, width: CGFloat(size.0), height: CGFloat(size.1))
    media.layoutIfNeeded()
    machine.resize(media.sizePx.0, media.sizePx.1, css: size, scale: scale)
    // css-env-1: the media root's insets (it is the viewport) before the animator resolves its inputs; the probe renders again
    // whenever they change.
    probe = DragonSafeAreaProbe(stage: stage)
    machine.setSafeArea(dragonSafeArea(media))
    // ANIM-b1 R7: CSS animations start at first style, so the first render shows their t = 0 values.
    machine.startAnimator(measurer)
    render()
    probe.onChange = { [weak self] in
      guard let self = self, self.machine.setSafeArea(dragonSafeArea(self.media)) else { return }
      self.render()
    }
    machine.onChange = { [weak self] in
      self?.render()
      self?.drive()
    }
    media.onSize = { [weak self] w, h, cw, ch in
      guard let self = self else { return }
      // css-env-1: the media root's new size changes how far the unsafe area reaches into it, and the probe sees only the stage.
      self.machine.setSafeArea(dragonSafeArea(self.media))
      self.machine.resize(w, h, css: (cw, ch), scale: self.scale)
    }
    observer = DragonReadingsObserver { [weak self] in
      guard let self = self, !self.injected else { return }
      self.machine.setReadings(DragonReadings.platform(self.media))
    }
    media.onStyle = { [weak self] in
      guard let self = self, !self.injected else { return }
      self.machine.setReadings(DragonReadings.platform(self.media))
    }
    // A clock step renders when the tree is next read (a script's dump) or at once on the display driver's tick.
    machine.onFrame = { [weak self] in self?.stale = true }
    if display {
      driver = DragonDisplayDriver(tick: { [weak self] dt in
        guard let self = self, let a = self.machine.animator else { return false }
        self.machine.advance(dt)
        if self.stale { self.render() }
        return a.busy
      })
      drive()
    }
  }

  /// MQ-R2: a script's env step: the readings it names, exactly, from now on.
  public func inject(_ r: DragonReadings) {
    injected = true
    machine.setReadings(r)
  }

  /// The views on screen, rendered for the current frame.
  public var tree: DragonTree {
    if stale { render() }
    return shown
  }

  private func drive() {
    guard let d = driver, let a = machine.animator, a.busy else { return }
    d.start()
  }

  /// env(titlebar-area-*): the host's titlebar area in CSS px from the media root's top left, or nil for none; renders again when it changed.
  public func setTitlebarArea(_ t: TitlebarArea?) {
    if machine.setTitlebarArea(t) { render() }
  }

  /// A script's resize step: the media root takes the new size, and its own layoutSubviews hands it to the machine.
  public func resize(_ width: Double, _ height: Double) {
    media.frame = CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height))
    media.layoutIfNeeded()
  }

  private func render() {
    stale = false
    // A fresh layout measurer per render, so a shaped one's cache never outlives a layout.
    let t = DragonTree()
    machine.build(t)
    media.addSubview(t.root)
    do {
      try t.apply(machine.input(scale), measurer: bridge.measurer, scale: scale, bridge: bridge)
    } catch {
      fatalError("dragon: the state mount could not lay out assignment \(machine.current): \(error)")
    }
    shown.root.removeFromSuperview()
    shown = t
    renders += 1
  }

  deinit { probe.removeFromSuperview() }
}

/// A case script: its case (identity and expected digests, the viewport it ends at), its start size and its steps, which run on a
/// DragonStateMount through the setters and the media root.
public struct DragonStateScript {
  public let dragonCase: DragonCase
  public let make: () -> DragonStateMachine
  public let start: (Double, Double)
  public let steps: [DragonScriptStep]

  /// Runs the steps on a mount; each set goes through the setter and each resize through the media root, so the mount re-renders.
  public func run(_ m: DragonStateMount) {
    for s in steps {
      switch s {
      case .set(let a, let b): m.machine.set(a, b)
      case .advance(let ms): m.machine.advance(ms)
      case .resize(let w, let h): m.resize(w, h)
      case .env(let reading, let v): m.inject(reading == 0 ? m.machine.readings.pointing(touch: v == 1) : reading == 1 ? m.machine.readings.motion(reduce: v == 1) : reading == 3 ? m.machine.readings.scheme(dark: v == 1) : m.machine.readings.pointers(v))
      case .dump: break
      }
    }
  }
}

/// A case script as a device case. Its views come only from a DragonStateMount, so its case builds nothing by itself.
public func dragonStateScriptCase(id: String, fixture: String, direction: String, compilerDigest: String, viewport: (width: Double, height: Double), start: (Double, Double), expectedDigests: [Double: String], make: @escaping () -> DragonStateMachine, steps: [DragonScriptStep]) -> DragonStateScript {
  let c = DragonCase(id: id, fixture: fixture, direction: direction, compilerDigest: compilerDigest, viewport: viewport, expectedDigests: expectedDigests, input: { _ in
    fatalError("dragon: script \(id) runs on a state mount, not as a layout case")
  }, build: { _ in
    fatalError("dragon: script \(id) runs on a state mount, not as a layout case")
  })
  return DragonStateScript(dragonCase: c, make: make, start: start, steps: steps)
}
`;
}

// A function, not a constant: emit/native-support.ts reads it while this module may still be initialising (import cycle).
function kotlinSupportText(): string {
  return String.raw`package dev.dragon.views

import android.view.ViewGroup
import dev.dragon.layout.AnimTables
import dev.dragon.layout.LayoutInput
import dev.dragon.layout.RadiusLength
import dev.dragon.layout.SafeAreaInsets
import dev.dragon.layout.TitlebarArea
import dev.dragon.layout.TextMeasurer
import dev.dragon.layout.block_NO_ENGINE_FAULTS
import dev.dragon.layout.environment_resolveEnvironment

/** One write of a state node in Android vocabulary: exactly what the android-views case emitter writes for the program write. */
sealed class DragonStateWrite {
  class Background(val c: DragonRGBA8) : DragonStateWrite()
  class BorderStyles(val s: Array<String>) : DragonStateWrite()
  class BorderColors(val c: Array<DragonRGBA8>) : DragonStateWrite()
  object Clip : DragonStateWrite()
  class ClipPath(val insets: DoubleArray) : DragonStateWrite()
  object ClipText : DragonStateWrite()
  class PaintOrder(val host: String, val bucket: Int, val rank: Int) : DragonStateWrite()
  class Radii(val lengths: Array<RadiusLength>) : DragonStateWrite()
  class Text(val text: String, val family: String, val color: DragonRGBA8) : DragonStateWrite()
  class SyntheticBold(val keys: DoubleArray, val values: DoubleArray) : DragonStateWrite()
  class Image(val data: String, val width: Double, val height: Double, val fit: String, val layer: Boolean, val pixelated: Boolean) : DragonStateWrite()
  class Visibility(val value: String, val canvas: Boolean) : DragonStateWrite()
}

/** One node record of a state program. */
class DragonStateNode(val id: String, val parent: String?, val kind: String, val writes: List<DragonStateWrite>)

/** One assignment's delta over the base: removed node ids, changed or added node records, the order when it differs, the variant. */
class DragonStateDelta(val removed: List<String>, val changed: List<DragonStateNode>, val order: List<String>?, val variant: Int)

/** One case-script step: set state s to its v-th domain value, advance the virtual clock, or mark the dump. */
sealed class DragonScriptStep {
  class Set(val s: Int, val v: Int) : DragonScriptStep()
  class Advance(val ms: Double) : DragonScriptStep()
  /** MQ-R1: the media root's new size in CSS px. */
  class Resize(val width: Double, val height: Double) : DragonScriptStep()
  /**
   * MQ-R2: inject device readings: reading 0 the pointer (v 0 a desktop mouse, 1 a touch screen), reading 1 reduced motion (v 1
   * reduce), reading 2 every pointer and hover reading (v the bits of DragonReadings.pointers), reading 3 the colour scheme (v 1 dark).
   */
  class Env(val reading: Int, val v: Int) : DragonScriptStep()
  object Dump : DragonScriptStep()
}

/** The finite-state runtime of one state program. */
class DragonStateMachine(
  val states: List<String>,
  val domains: List<List<String>>,
  private val base: List<DragonStateNode>,
  private val deltas: List<DragonStateDelta>,
  private val next: List<List<List<Int>>>,
  initial: Int,
  private val variants: List<(Double, Double, Double) -> LayoutInput>,
  private val skipRelayout: Boolean,
  viewport: Pair<Double, Double>,
  /** MQ-R1: the band table and env#band state of a band program; null for a program of one band. */
  val band: DragonBandBinding?,
  initialBand: Int,
  private val anim: AnimTables? = null,
) {
  private val baseById = HashMap<String, DragonStateNode>()
  private val initialAssignment = initial
  private var animatorMeasurer: TextMeasurer? = null
  /**
   * css-env-1 env(safe-area-inset-*): the mount's measured insets in CSS px, which every engine input the machine lays out or
   * animates from carries in place of its compile-time zeros (setSafeArea).
   */
  var safeArea = SafeAreaInsets(0.0, 0.0, 0.0, 0.0)
    private set
  val clock = DragonVirtualClock()
  /** The band of the current assignment, and the viewport (CSS px) the engine lays out at: the media root's size. */
  var bandIndex: Int = initialBand
    private set
  var viewport: Pair<Double, Double> = viewport
    private set
  /**
   * MQ-R2: the device readings the band lookup answers the device atoms from, and the media root's size in whole device px and its
   * scale, which a readings change looks the band up at.
   */
  var readings: DragonReadings = DragonReadings.DESKTOP
  private var sizePx: Pair<Double, Double> = Pair(0.0, 0.0)
  private var scale: Double = 0.0
  /** ANIM-b1: the animator over the program's animation tables, started by the mount (null without tables). */
  var animator: DragonAnimator? = null
    private set
  /** Called after every clock step that moved an animator; a DragonStateMount uses it to render the new frame. */
  var onFrame: (() -> Unit)? = null
  var current: Int = initial
    private set
  var laidOut: Int = deltas[initial].variant
    private set
  /** Called after every committed setter; a DragonStateMount uses it to rebuild and lay out the views on screen. */
  var onChange: (() -> Unit)? = null
  private val nodes = HashMap<String, DragonStateNode>()
  private var order: List<String> = emptyList()

  init {
    if (band != null && band.table.bands.size != domains[band.state].size) throw IllegalStateException("dragon: the band table has " + band.table.bands.size + " bands, env#band " + domains[band.state].size + " values")
    for (n in base) baseById[n.id] = n
    val d = deltas[initial]
    val removed = d.removed.toHashSet()
    for (n in base) if (!removed.contains(n.id)) nodes[n.id] = n
    for (n in d.changed) nodes[n.id] = n
    order = d.order ?: base.map { it.id }.filter { nodes.containsKey(it) }
  }

  /** Sets state s to its v-th domain value; an index out of range or an unreachable result fails before any change. */
  fun set(s: Int, v: Int) {
    if (s < 0 || s >= states.size) throw IllegalStateException("dragon: no state " + s + " (" + states.size + " states)")
    if (v < 0 || v >= domains[s].size) throw IllegalStateException("dragon: " + states[s] + ": value " + v + " is outside the domain " + domains[s])
    val to = next[current][s][v]
    if (to < 0) throw IllegalStateException("dragon: " + states[s] + " = " + domains[s][v] + " is unreachable from assignment " + current)
    val from = deltas[current]
    val d = deltas[to]
    val touched = HashSet<String>()
    touched.addAll(from.removed)
    for (n in from.changed) touched.add(n.id)
    touched.addAll(d.removed)
    for (n in d.changed) touched.add(n.id)
    val removed = d.removed.toHashSet()
    val changed = HashMap<String, DragonStateNode>()
    for (n in d.changed) changed[n.id] = n
    for (id in touched) {
      val n = if (removed.contains(id)) null else (changed[id] ?: baseById[id])
      if (n == null) nodes.remove(id) else nodes[id] = n
    }
    order = d.order ?: base.map { it.id }.filter { nodes.containsKey(it) }
    if (!skipRelayout && d.variant != laidOut) laidOut = d.variant
    current = to
    // ANIM-b1 R4: one style change event per setter call.
    animator?.event(to)
    onChange?.invoke()
  }

  /** ANIM-b1: starts the animator at the current assignment, with every assignment's input resolved at scale 1 and the current viewport by measurer (R14). */
  fun startAnimator(measurer: TextMeasurer) {
    val t = anim ?: return
    if (animator != null) return
    animatorMeasurer = measurer
    animator = DragonAnimator(t, animatorInputs(measurer), initialAssignment, current)
  }

  /** Every assignment's engine input resolved at scale 1 and the current viewport: where the animator reads length endpoints. */
  private fun animatorInputs(measurer: TextMeasurer): List<LayoutInput> =
    deltas.map { environment_resolveEnvironment(laid(it.variant, 1.0), block_NO_ENGINE_FAULTS, measurer) }

  /** Variant v's engine input at dpr and the current viewport, with the measured insets. */
  private fun laid(v: Int, dpr: Double): LayoutInput = dragonWithTitlebarArea(dragonWithSafeArea(variants[v](dpr, viewport.first, viewport.second), safeArea), titlebarArea)

  /**
   * css-env-1: takes the mount's measured insets. Returns whether they differed, so the mount renders again. The animator keeps
   * the inputs it started with: native refuses animating a value that reads env() (refuseAnimatedSafeAreaInsets), so none of its
   * endpoints depends on the insets.
   */
  fun setSafeArea(s: SafeAreaInsets): Boolean {
    if (dragonSameInsets(s, safeArea)) return false
    safeArea = s
    return true
  }

  /** env(titlebar-area-*): the host's titlebar area in CSS px, or null for none, where each name takes its fallback. */
  var titlebarArea: TitlebarArea? = null
    private set

  /**
   * env(titlebar-area-*): takes the host's titlebar area. Returns whether it differed, so the mount renders again; the animator's
   * inputs stay, as for the insets (refuseAnimatedSafeAreaInsets refuses animating any env() value).
   */
  fun setTitlebarArea(t: TitlebarArea?): Boolean {
    if (dragonSameTitlebarArea(t, titlebarArea)) return false
    titlebarArea = t
    return true
  }

  /** The clock step (R2): the virtual clock and every running transition and animation move by ms. */
  fun advance(ms: Double) {
    clock.advance(ms)
    val a = animator ?: return
    a.advance(ms)
    onFrame?.invoke()
  }

  /** Sets a state by key to a domain value by key (the case scripts' untyped path); an unknown key fails. */
  fun set(state: String, value: String) {
    val s = states.indexOf(state)
    if (s < 0) throw IllegalStateException("dragon: no state " + state + "; the states are " + states)
    val v = domains[s].indexOf(value)
    if (v < 0) throw IllegalStateException("dragon: " + state + ": " + value + " is not in the domain " + domains[s])
    set(s, v)
  }

  /** Builds the Dragon views of the live node records, writing each as the case emitter does. */
  fun build(t: DragonTree) {
    for (id in order) {
      val n = nodes[id] ?: throw IllegalStateException("dragon: the state runtime orders " + id + ", which it does not hold")
      if (n.kind == "text") {
        val v = t.textNode(n.id, n.parent, n.kind)
        for (w in n.writes) {
          when (w) {
            // ANIM-b1 R9: a text run draws its element's animated colour.
            is DragonStateWrite.Text -> v.dragonSetText(w.text, w.family, n.parent?.let { animator?.color(it, "color") } ?: w.color)
            is DragonStateWrite.SyntheticBold -> v.dragonSetSyntheticBold(w.keys, w.values)
            else -> throw IllegalStateException("dragon: text " + n.id + " holds a box write")
          }
        }
        continue
      }
      val v = t.boxNode(n.id, n.parent, n.kind)
      for (w in n.writes) {
        when (w) {
          is DragonStateWrite.Background -> dragonBackground(v, animator?.color(n.id, "background-color") ?: w.c)
          is DragonStateWrite.BorderStyles -> v.dragonBorderStyles = w.s
          is DragonStateWrite.BorderColors -> v.dragonBorderColors = dragonAnimatedSides(animator, n.id, w.c)
          is DragonStateWrite.Clip -> v.dragonEnableClip()
          is DragonStateWrite.ClipPath -> dragonSetClipPath(v, w.insets)
          is DragonStateWrite.ClipText -> dragonClipText(v)
          is DragonStateWrite.PaintOrder -> dragonSetPaintOrder(t, v, w.host, w.bucket, w.rank)
          is DragonStateWrite.Radii -> dragonSetRadii(v, w.lengths)
          is DragonStateWrite.Image -> {
            v.dragonSetImage(w.data, w.width, w.height, w.fit, w.layer)
            if (w.pixelated) v.dragonSetImagePixelated()
          }
          is DragonStateWrite.Visibility -> dragonVisibility(v, w.value, w.canvas)
          is DragonStateWrite.Text, is DragonStateWrite.SyntheticBold -> throw IllegalStateException("dragon: box " + n.id + " holds a text write")
        }
      }
      // ANIM-b2: a node whose transform animates takes the frame's through the view's transform writer.
      animator?.transform(n.id)?.let { v.dragonSetTransform(it.ops, it.origin) }
    }
  }

  /** The engine input last laid out, at the current viewport, with the animator's frame lengths patched in (R16). */
  fun input(dpr: Double): LayoutInput {
    val i = laid(laidOut, dpr)
    return animator?.patch(i) ?: i
  }

  /**
   * MQ-R1 (T067 R5): one size change of the media root: its whole device px pick the band, its CSS px are the viewport. The new band
   * first, through env#band's delta when it changes (whose setter lays out once), else one layout at the new size.
   */
  fun resize(widthPx: Double, heightPx: Double, css: Pair<Double, Double>, scale: Double) {
    sizePx = Pair(widthPx, heightPx)
    this.scale = scale
    val moved = css != viewport
    viewport = css
    // A running animator re-resolves its length endpoints at the new size, in that same style change event (Chrome's restyle).
    val a = animator
    val m = animatorMeasurer
    if (moved && a != null && m != null) a.stage(animatorInputs(m))
    val b = band
    if (b != null) {
      val to = dragonBandAt(b, widthPx, heightPx, scale, readings)
      if (to != bandIndex) {
        bandIndex = to
        set(b.state, to)
        return
      }
    }
    // R4: a size change is a style change event of its own, in the same assignment.
    if (moved) animator?.event(current)
    onChange?.invoke()
  }

  /**
   * MQ-R2 (T067 R9): new device readings: the band of the root on them, through env#band's delta when it moves (whose setter lays
   * out once); the same band needs no layout, as the viewport has not changed.
   */
  fun applyReadings(r: DragonReadings) {
    readings = r
    val b = band ?: return
    if (scale <= 0.0) return
    val to = dragonBandAt(b, sizePx.first, sizePx.second, scale, readings)
    if (to != bandIndex) {
      bandIndex = to
      set(b.state, to)
    }
  }
}

/** The border colours of a box with the animator's frame colours of its sides (R9 currentcolor sides included). */
fun dragonAnimatedSides(a: DragonAnimator?, id: String, c: Array<DragonRGBA8>): Array<DragonRGBA8> {
  if (a == null) return c
  val sides = arrayOf("border-top-color", "border-right-color", "border-bottom-color", "border-left-color")
  return Array(c.size) { a.color(id, sides[it]) ?: c[it] }
}

/**
 * A state machine on screen: the Dragon views of its live records, laid out with the engine input it last laid out, in a stage.
 * Every committed setter rebuilds the views from the records, lays them out and swaps them in for the previous ones, so a typed
 * setter call changes what is on screen.
 */
class DragonStateMount(val machine: DragonStateMachine, private val stage: ViewGroup, private val measurer: TextMeasurer, private val scale: Double, private val bridge: DragonBridge, size: Pair<Double, Double>, display: Boolean = false) {
  private var shown: DragonTree = DragonTree(stage.context)
  var renders = 0
    private set
  /** MQ-R1: the Dragon root view the tree is laid out in; its own size is the environment (T067 R6). */
  val media = DragonMediaRoot(stage.context)
  /** The CSS size a script's resize step asked for, read by the next size change; null for a size the system set. */
  private var requested: Pair<Double, Double>? = size
  /** MQ-R2: the platform readings' observer, and whether a script injected its own (the platform then no longer reaches the machine). */
  private var observer: DragonReadingsObserver? = null
  var injected = false
    private set
  private var stale = false
  private var driver: DragonDisplayDriver? = null
  private val probe: DragonSafeAreaProbe<DragonStateMount>

  /** The views on screen, rendered for the current frame. */
  val tree: DragonTree
    get() {
      if (stale) render()
      return shown
    }

  init {
    machine.readings = DragonReadings.platform(stage.context)
    stage.addView(media, ViewGroup.LayoutParams(pxOf(size.first), pxOf(size.second)))
    media.onSize = { w, h ->
      val css = requested ?: Pair(w / scale, h / scale)
      requested = null
      // css-env-1: the media root's new size changes how far the unsafe area reaches into it.
      machine.setSafeArea(dragonSafeArea(media, scale))
      machine.resize(w, h, css, scale)
    }
    // The first size: laid out here, so the machine takes its band before the first render; the setter then renders nothing.
    media.layout(0, 0, pxOf(size.first), pxOf(size.second))
    // css-env-1: the media root's insets (it is the viewport) before the animator resolves its inputs; the probe renders again
    // whenever they change.
    machine.setSafeArea(dragonSafeArea(media, scale))
    probe = DragonSafeAreaProbe(stage, this) { m -> if (m.machine.setSafeArea(dragonSafeArea(m.media, m.scale))) m.render() }
    // ANIM-b1 R7: CSS animations start at first style, so the first render shows their t = 0 values.
    machine.startAnimator(measurer)
    render()
    machine.onChange = {
      render()
      drive()
    }
    // A clock step renders when the tree is next read (a script's dump) or at once on the display driver's tick.
    machine.onFrame = { stale = true }
    // display: drive the animator from the display (Choreographer) while it is busy; off for the lanes, whose clock is the script's.
    if (display) {
      driver = DragonDisplayDriver { dt ->
        val a = machine.animator
        if (a == null) false else {
          machine.advance(dt)
          if (stale) render()
          a.busy
        }
      }
      drive()
    }
    observer = DragonReadingsObserver(stage.context) {
      if (!injected) machine.applyReadings(DragonReadings.platform(stage.context))
    }
    // The colour scheme: the configuration the system hands the root when the night mode changes in place.
    media.onConfiguration = { c ->
      if (!injected) machine.applyReadings(DragonReadings.platform(stage.context, c))
    }
  }

  /** MQ-R2: a script's env step: the readings it names, exactly, from now on. */
  fun inject(r: DragonReadings) {
    injected = true
    machine.applyReadings(r)
  }

  /**
   * Stops observing the platform readings (the animator duration scale's ContentObserver and the InputDeviceListener). The app owns
   * the mount's lifetime: it calls close() when it removes the mount from its view tree, or the observers stay registered.
   */
  fun close() {
    observer?.close()
    observer = null
    (probe.parent as? ViewGroup)?.removeView(probe)
  }

  /** Takes the media root, with the views, and the safe-area probe off the stage, and closes the mount; it renders no more. */
  fun unmount() {
    close()
    machine.onChange = null
    machine.onFrame = null
    driver?.stop()
    stage.removeView(media)
  }

  private fun drive() {
    val d = driver ?: return
    val a = machine.animator ?: return
    if (a.busy) d.start()
  }

  /** CSS px to the whole device px the view takes: ceil, as DragonTree.apply sizes the root. */
  private fun pxOf(css: Double): Int = kotlin.math.ceil(css * scale).toInt()

  /** env(titlebar-area-*): the host's titlebar area in CSS px from the media root's top left, or null for none; renders again when it changed. */
  fun setTitlebarArea(t: TitlebarArea?) {
    if (machine.setTitlebarArea(t)) render()
  }

  /** A script's resize step: the media root takes the new size, and its own onSizeChanged hands it to the machine. */
  fun resize(width: Double, height: Double) {
    requested = Pair(width, height)
    // The stage's own LayoutParams type is kept (a FrameLayout measures its children with MarginLayoutParams; a plain
    // ViewGroup.LayoutParams set here would fail its next measure pass with a ClassCastException).
    val lp = media.layoutParams
    lp.width = pxOf(width)
    lp.height = pxOf(height)
    media.layoutParams = lp
    media.layout(media.left, media.top, media.left + pxOf(width), media.top + pxOf(height))
  }

  private fun render() {
    stale = false
    // A fresh layout measurer per render, so a shaped one's cache never outlives a layout.
    val t = DragonTree(stage.context)
    machine.build(t)
    t.apply(machine.input(scale), bridge.measurer, scale, bridge)
    media.addView(t.root, ViewGroup.LayoutParams(t.root.dragonFrame[2], t.root.dragonFrame[3]))
    media.removeView(shown.root)
    shown = t
    renders++
  }
}

/** A case script: its case (identity and expected digests) and its steps, which run on a DragonStateMount through the setters. */
class DragonStateScript(val dragonCase: DragonCase, val make: () -> DragonStateMachine, val start: Pair<Double, Double>, val steps: List<DragonScriptStep>) {
  /** Runs the steps on a mount; each set goes through the setter and each resize through the media root, so the mount re-renders. */
  fun run(m: DragonStateMount) {
    for (s in steps) {
      when (s) {
        is DragonScriptStep.Set -> m.machine.set(s.s, s.v)
        is DragonScriptStep.Advance -> m.machine.advance(s.ms)
        is DragonScriptStep.Resize -> m.resize(s.width, s.height)
        is DragonScriptStep.Env -> m.inject(if (s.reading == 0) m.machine.readings.pointing(s.v == 1) else if (s.reading == 1) m.machine.readings.motion(s.v == 1) else if (s.reading == 3) m.machine.readings.scheme(s.v == 1) else m.machine.readings.pointers(s.v))
        is DragonScriptStep.Dump -> {}
      }
    }
  }
}

/** A case script as a device case. Its views come only from a DragonStateMount, so its case builds nothing by itself. */
fun dragonStateScriptCase(id: String, fixture: String, direction: String, compilerDigest: String, width: Double, height: Double, start: Pair<Double, Double>, expectedDigests: Map<Double, String>, make: () -> DragonStateMachine, steps: List<DragonScriptStep>): DragonStateScript {
  val c = DragonCase(id, fixture, direction, compilerDigest, width, height, expectedDigests, { _ ->
    throw IllegalStateException("dragon: script " + id + " runs on a state mount, not as a layout case")
  }, { _ ->
    throw IllegalStateException("dragon: script " + id + " runs on a state mount, not as a layout case")
  })
  return DragonStateScript(c, make, start, steps)
}
`;
}

/** The state runtime support source of a backend. */
export function stateSupport(backend: NativeBackend, header: (what: string) => string): GeneratedFile {
  return backend === 'uikit'
    ? { path: 'Support/DragonState.swift', text: header('the finite-state runtime and case-script cases') + swiftSupportText() }
    : { path: 'kotlin/dev/dragon/views/DragonState.kt', text: header('the finite-state runtime and case-script cases') + kotlinSupportText() };
}

// ---------------------------------------------------------------- per state program sources

type Lang = 'swift' | 'kotlin';

const rgba = (c: Rgba8): string => `DragonRGBA8(${c.r}, ${c.g}, ${c.b}, ${c.alpha})`;

/**
 * A node record as a DragonStateNode literal (the interaction runtime emits its deltas with it too). moving holds the nodes whose
 * transform animates (ANIM-b2): the animator writes their transform every frame, static value included.
 */
export function nodeLit(lang: Lang, n: ProgramNode, moving: ReadonlySet<string> = new Set()): string {
  const q = (s: string): string => stringLit(lang, s);
  // GEN-c: a text marker's text node (native-program.ts), like a symbol's marker write, is drawn on the static program only.
  if (n.kind === 'text' && n.parent !== null && n.parent.endsWith('::marker')) throw new StateEmitError(`${n.id}: a list marker in a state program has no state-node write (GEN-c draws markers on the static program only)`);
  const writes: string[] = [];
  for (const w of n.writes) {
    switch (w.kind) {
      case 'background-color':
        // PNT1-opacity-b: a folded fill is drawn over its backdrop from the static program only, as opacity is (below).
        if (w.folded === true) throw new StateEmitError(`${n.id}: a fractional opacity folded into the fill has no state-node write (PNT1-opacity-b draws it on the static program only)`);
        writes.push(lang === 'swift' ? `.background(${rgba(w.color)})` : `DragonStateWrite.Background(${rgba(w.color)})`);
        break;
      case 'border-styles':
        writes.push(lang === 'swift' ? `.borderStyles([${w.styles.map(q).join(', ')}])` : `DragonStateWrite.BorderStyles(arrayOf(${w.styles.map(q).join(', ')}))`);
        break;
      case 'border-colors':
        writes.push(lang === 'swift' ? `.borderColors([${w.colors.map(rgba).join(', ')}])` : `DragonStateWrite.BorderColors(arrayOf(${w.colors.map(rgba).join(', ')}))`);
        break;
      case 'padding-box-clip':
        writes.push(lang === 'swift' ? '.clip' : 'DragonStateWrite.Clip');
        break;
      case 'paint-order': {
        if (!Number.isInteger(w.bucket) || !Number.isInteger(w.rank)) throw new StateEmitError(`${n.id}: paint order bucket ${w.bucket} or rank ${w.rank} is not an integer`);
        writes.push(lang === 'swift' ? `.paintOrder(${q(w.host)}, ${w.bucket}, ${w.rank})` : `DragonStateWrite.PaintOrder(${q(w.host)}, ${w.bucket}, ${w.rank})`);
        break;
      }
      case 'font': {
        const color = n.writes.find((x) => x.kind === 'text-color');
        if (color === undefined || color.kind !== 'text-color') throw new StateEmitError(`${n.id}: a text run without a colour`);
        writes.push(lang === 'swift' ? `.text(${q(n.text ?? '')}, ${q(w.font.family)}, ${rgba(color.color)})` : `DragonStateWrite.Text(${q(n.text ?? '')}, ${q(w.font.family)}, ${rgba(color.color)})`);
        break;
      }
      case 'border-widths':
      case 'text-color':
        break;
      case 'synthetic-oblique':
        // TXT-W: the state runtime's text record carries no shear; a sheared run is drawn from the static program only.
        throw new StateEmitError(`${n.id}: a synthetic oblique in a state program has no state-node write (TXT-W shears glyphs on the static program only)`);
      case 'synthetic-bold':
        writes.push(lang === 'swift' ? `.syntheticBold([${w.keys.map(doubleLit).join(', ')}], [${w.values.map(doubleLit).join(', ')}])` : `DragonStateWrite.SyntheticBold(doubleArrayOf(${w.keys.map(doubleLit).join(', ')}), doubleArrayOf(${w.values.map(doubleLit).join(', ')}))`);
        break;
      case 'text-stroke':
        // TXT-FX: the state runtime's text record carries no stroke; a stroked run is drawn from the static program only.
        throw new StateEmitError(`${n.id}: a text stroke in a state program has no state-node write (TXT-FX strokes glyphs on the static program only)`);
      case 'transform':
        if (moving.has(n.id)) break;
        // PNT2 integration: a state record holds no transform write; a transformed node of a state program is refused here, by name.
        throw new StateEmitError(`${n.id}: a transform in a state program has no state-node write (PNT2 writes transforms on the static program only)`);
      case 'opacity':
      case 'opacity-group':
      case 'filter-group':
      case 'opacity-nested':
        // PNT1 writes opacity on the static program only; the state runtime has no opacity writer yet (nor a group overlay).
        throw new StateEmitError(`${n.id}: the state runtime cannot write ${w.kind} yet`);
      case 'scroll-container':
      case 'scroll-indicators-hidden':
      case 'scroll-bounce':
        // OVFL-B: the state runtime rebuilds clip views only; a scroll view under component states is refused here, by name.
        throw new StateEmitError(`${n.id}: a scroll container in a state program is not supported yet (OVFL-B scroll views under SELD-R states)`);
      case 'replaced-image':
        // REPL-a under SELD-R states: the record rebuilds the image as the case emitter writes it (emit/paint/image.ts).
        writes.push(lang === 'swift' ? `.image(${stringLit(lang, w.data)}, ${doubleLit(w.width)}, ${doubleLit(w.height)}, ${stringLit(lang, w.fit)}, ${w.pixelated})` : `DragonStateWrite.Image(${stringLit(lang, w.data)}, ${doubleLit(w.width)}, ${doubleLit(w.height)}, ${stringLit(lang, w.fit)}, ${w.layer}, ${w.pixelated})`);
        break;
      case 'foreign-view':
      case 'video-view':
      case 'svg-shapes':
      case 'runtime-image':
        // REPL-a draws a run-time image or hosts a web view, MEDIA-EL a video player, and SVG-a2 an svg's shapes, from its own paint stage; the state runtime does not rebuild them yet.
        throw new StateEmitError(`${n.id}: a ${w.kind} write in a state program is not supported yet (run-time images, web views, videos and svgs under SELD-R states)`);
      case 'border-radius':
        writes.push(lang === 'swift' ? `.radii([${w.lengths.map((l) => radiusLengthLit('swift', l)).join(', ')}])` : `DragonStateWrite.Radii(arrayOf(${w.lengths.map((l) => radiusLengthLit('kotlin', l)).join(', ')}))`);
        break;
      case 'box-shadow':
      case 'outline':
        // The state runtime has no writer for these yet (PNT1 paints them from the program); a case script would drop them.
        throw new StateEmitError(`${n.id}: the state runtime cannot write ${w.kind} yet`);
      case 'background-layers':
        // BG2-a: a state record holds no gradient write; the layers are painted from the static program only.
        throw new StateEmitError(`${n.id}: background layers in a state program have no state-node write (BG2 writes them on the static program only)`);
      case 'background-image':
        // BG2-u: a state record holds no url() layer write; the image is drawn from the static program only.
        throw new StateEmitError(`${n.id}: a url() background image in a state program has no state-node write (BG2-u writes it on the static program only)`);
      case 'text-decoration':
        // TDEC-b draws decorations from the static program only; the state runtime has no decoration writer yet.
        throw new StateEmitError(`${n.id}: text decorations in a state program have no state-node write (TDEC-b draws them on the static program only)`);
      case 'text-shadow':
        // TXT-FX draws text shadows from the static program only; the state runtime has no text shadow writer yet.
        throw new StateEmitError(`${n.id}: text shadows in a state program have no state-node write (TXT-FX draws them on the static program only)`);
      case 'visibility':
        writes.push(lang === 'swift' ? `.visibility(${q(w.value)}, ${w.canvas})` : `DragonStateWrite.Visibility(${q(w.value)}, ${w.canvas})`);
        break;
      case 'clip-rect-empty':
      case 'clip-rect-label':
        // MASK-CLIP: a state record holds no clip write; the empty clip rect hides the box on the static program only.
        throw new StateEmitError(`${n.id}: a clip rect in a state program has no state-node write (MASK-CLIP writes it on the static program only)`);
      case 'clip-path-inset': {
        const insets = clipPathInsets(w.edges).map(doubleLit);
        writes.push(lang === 'swift' ? `.clipPath([${insets.join(', ')}])` : `DragonStateWrite.ClipPath(doubleArrayOf(${insets.join(', ')}))`);
        break;
      }
      case 'clip-text':
        writes.push(lang === 'swift' ? '.clipText' : 'DragonStateWrite.ClipText');
        break;
      case 'clip-path-shape':
        // MASK-CLIP: a state record holds no clip-path shape write; the shape is drawn on the static program only.
        throw new StateEmitError(`${n.id}: a clip-path in a state program has no state-node write (MASK-CLIP writes it on the static program only)`);
      case 'mask-layer':
        // MASK-CLIP: a state record holds no mask write; the gradient mask is drawn on the static program only.
        throw new StateEmitError(`${n.id}: a gradient mask in a state program has no state-node write (MASK-CLIP writes it on the static program only)`);
      case 'select-arrow':
        // FORM-b: a state record holds no arrow write; the arrow is drawn on the static program only.
        throw new StateEmitError(`${n.id}: a select's drop-down arrow in a state program has no state-node write (FORM-b draws it on the static program only)`);
      case 'checkbox':
        // FORM-checkbox: a state record holds no checkbox write; the checkbox is drawn on the static program only.
        throw new StateEmitError(`${n.id}: a checkbox in a state program has no state-node write (FORM-checkbox draws it on the static program only)`);
      case 'list-marker':
        // GEN-c: a state record holds no marker write; the marker is drawn on the static program only.
        throw new StateEmitError(`${n.id}: a list marker in a state program has no state-node write (GEN-c draws markers on the static program only)`);
      default: {
        // A write kind added to the program but not here would otherwise vanish from the generated record without a word.
        const unknown: never = w;
        throw new StateEmitError(`${n.id}: no state-node write for ${JSON.stringify(unknown)}`);
      }
    }
  }
  if (n.kind === 'text' && !writes.some((x) => x.startsWith(lang === 'swift' ? '.text(' : 'DragonStateWrite.Text('))) throw new StateEmitError(`${n.id}: a text node without a text run`);
  const parent = n.parent === null ? (lang === 'swift' ? 'nil' : 'null') : q(n.parent);
  return lang === 'swift' ? `DragonStateNode(${q(n.id)}, ${parent}, ${q(n.kind)}, [${writes.join(', ')}])` : `DragonStateNode(${q(n.id)}, ${parent}, ${q(n.kind)}, listOf(${writes.join(', ')}))`;
}

const list = (lang: Lang, items: readonly string[]): string => (lang === 'swift' ? `[${items.join(', ')}]` : `listOf(${items.join(', ')})`);

/** A delta as a DragonStateDelta literal. */
export function deltaLit(lang: Lang, d: StateDelta, moving: ReadonlySet<string> = new Set()): string {
  const q = (s: string): string => stringLit(lang, s);
  const order = d.order === null ? (lang === 'swift' ? 'nil' : 'null') : list(lang, d.order.map(q));
  const removed = d.removed.length === 0 && lang === 'kotlin' ? 'emptyList()' : list(lang, d.removed.map(q));
  const changed = d.changed.length === 0 && lang === 'kotlin' ? 'emptyList()' : list(lang, d.changed.map((n) => nodeLit(lang, n, moving)));
  return `DragonStateDelta(${removed}, ${changed}, ${order}, ${d.variant})`;
}

/** A state key as doc-comment text: one line, and never the end of a block comment. */
export const commentText = (s: string): string => s.replace(/[\r\n\u2028\u2029]/g, ' ').replace(/\*\//g, '* /');

/** An identifier from any text: letters, digits and _, never a keyword (every name carries a prefix). */
const ident = (s: string): string => s.replace(/[^A-Za-z0-9]/g, '_');

/** The typed setter names of a state program: one per state, and the enum case of each domain value (unique per state). */
export function typedSetters(sp: StateProgram): { readonly name: string; readonly boolean: boolean; readonly cases: readonly string[] }[] {
  const names = new Set<string>();
  return sp.states.map((s) => {
    let name = `set_${ident(s.instance)}_${ident(s.state)}`;
    while (names.has(name)) name += '_';
    names.add(name);
    // A Bool setter needs both values reachable: with only one, the other argument would name no domain value.
    const boolean = s.domain.length === 2 && s.domain.includes(true) && s.domain.includes(false);
    const seen = new Set<string>();
    const cases = s.domain.map((v) => {
      let c = `v_${ident(v === null ? 'null' : String(v))}`;
      while (seen.has(c)) c += '_';
      seen.add(c);
      return c;
    });
    return { name, boolean, cases };
  });
}

function stepLit(lang: Lang, sp: StateProgram, id: string, step: ScriptStep): string {
  switch (step.kind) {
    case 'set': {
      const s = sp.states.findIndex((x) => x.key === step.state);
      const state = sp.states[s];
      if (state === undefined) throw new StateEmitError(`${id}: no state ${step.state}`);
      const v = state.domain.findIndex((d) => valueKey(d) === valueKey(step.value));
      if (v < 0) throw new StateEmitError(`${id}: ${step.state} has no value ${valueKey(step.value)}`);
      return lang === 'swift' ? `.set(${s}, ${v})` : `DragonScriptStep.Set(${s}, ${v})`;
    }
    case 'advance':
      if (!Number.isFinite(step.ms) || step.ms < 0) throw new StateEmitError(`${id}: advance(${step.ms}) is not a finite, non-negative step`);
      return lang === 'swift' ? `.advance(${doubleLit(step.ms)})` : `DragonScriptStep.Advance(${doubleLit(step.ms)})`;
    case 'resize':
      if (![step.width, step.height].every((v) => Number.isFinite(v) && v > 0)) throw new StateEmitError(`${id}: resize(${step.width}, ${step.height}) is not a positive size`);
      return lang === 'swift' ? `.resize(${doubleLit(step.width)}, ${doubleLit(step.height)})` : `DragonScriptStep.Resize(${doubleLit(step.width)}, ${doubleLit(step.height)})`;
    case 'env': {
      if (step.reading === 'pointers') return lang === 'swift' ? `.env(2, ${pointerBits(step.value)})` : `DragonScriptStep.Env(2, ${pointerBits(step.value)})`;
      const reading = step.reading === 'pointer' ? 0 : step.reading === 'motion' ? 1 : 3;
      const v = step.value === 'touch' || step.value === 'reduce' || step.value === 'dark' ? 1 : 0;
      return lang === 'swift' ? `.env(${reading}, ${v})` : `DragonScriptStep.Env(${reading}, ${v})`;
    }
    case 'dump':
      return lang === 'swift' ? '.dump' : 'DragonScriptStep.Dump';
    case 'tap':
      throw new StateEmitError(`${id}: tap(${step.x}, ${step.y}) needs the device hit runtime (the device-hit lane), which is not emitted yet`);
  }
}

function machineSource(lang: Lang, e: StateEmit, k: number, faults: StateFaults): string {
  const q = (s: string): string => stringLit(lang, s);
  const sp = e.program;
  if (e.name !== undefined && !/^[A-Z][A-Za-z0-9]*$/.test(e.name)) throw new StateEmitError(`${e.id}: the name ${JSON.stringify(e.name)} is not an identifier starting with an ASCII capital`);
  const p = e.name === undefined ? `dragonStates${k}` : `dragon${e.name}States`;
  const out: string[] = [`// state program ${commentText(e.id)} (${sp.assignments.length} assignments, ${sp.variants.length} layout variants)`];
  const variantFns: string[] = [];
  sp.variants.forEach((variant, j) => {
    const input = inputFunctions(lang, variant.root, `${p}V${j}`);
    out.push(...input.decls);
    const fn = `${p}Input${j}`;
    variantFns.push(lang === 'swift' ? fn : `::${fn}`);
    // MQ-R1: the viewport is the machine's (the media root's CSS size), not a literal.
    out.push(lang === 'swift'
      ? `private func ${fn}(_ dpr: Double, _ vw: Double, _ vh: Double) -> LayoutInput {\n  return LayoutInput(Viewport(vw, vh), dpr, ${liveEnvironmentArgs('swift', 'vw', 'vh', variant.rootFontSize)}, ${input.root})\n}`
      : `private fun ${fn}(dpr: Double, vw: Double, vh: Double): LayoutInput = LayoutInput(Viewport(vw, vh), dpr, ${liveEnvironmentArgs('kotlin', 'vw', 'vh', variant.rootFontSize)}, ${input.root})`);
  });
  // Every table is its own typed constant, so no single literal grows past what the type checkers handle quickly.
  const decl = (name: string, type: string, value: string): string => (lang === 'swift' ? `private let ${name}: ${type} = ${value}` : `private val ${name}: ${type} = ${value}`);
  const kt = lang === 'kotlin';
  out.push(decl(`${p}States`, kt ? 'List<String>' : '[String]', list(lang, sp.states.map((s) => q(s.key)))));
  out.push(decl(`${p}Domains`, kt ? 'List<List<String>>' : '[[String]]', list(lang, sp.states.map((s) => list(lang, s.domain.map((v) => q(valueKey(v))))))));
  const moving = new Set((e.anim?.origins ?? []).map((o) => o.node));
  sp.base.nodes.forEach((n, i) => out.push(decl(`${p}Node${i}`, 'DragonStateNode', nodeLit(lang, n, moving))));
  out.push(decl(`${p}Base`, kt ? 'List<DragonStateNode>' : '[DragonStateNode]', list(lang, sp.base.nodes.map((_, i) => `${p}Node${i}`))));
  sp.deltas.forEach((d, i) => out.push(decl(`${p}Delta${i}`, 'DragonStateDelta', deltaLit(lang, d, moving))));
  out.push(decl(`${p}Deltas`, kt ? 'List<DragonStateDelta>' : '[DragonStateDelta]', list(lang, sp.deltas.map((_, i) => `${p}Delta${i}`))));
  out.push(decl(`${p}Next`, kt ? 'List<List<List<Int>>>' : '[[[Int]]]', list(lang, sp.next.map((a) => list(lang, a.map((st) => list(lang, st.map(String))))))));
  const skip = faults.setterSkipsRelayout ? 'true' : 'false';
  // MQ-R1: a band program carries its band table and env#band's index; its initial band is the initial assignment's.
  const bandState = sp.states.findIndex((s) => s.key === BAND_KEY);
  if ((bandState >= 0) !== (e.band !== undefined)) throw new StateEmitError(`${e.id}: a band program needs its band table, and only a band program has one`);
  const band = e.band === undefined ? (lang === 'swift' ? 'nil' : 'null') : `DragonBandBinding(${p}Bands, ${bandState})`;
  const initialBand = bandState < 0 ? 0 : (((sp.assignments[sp.initial] as StateProgram['assignments'][number]).assignment.find((a) => a.state.instance === '@env')?.value as number | undefined) ?? 0);
  if (e.band !== undefined) out.push(decl(`${p}Bands`, 'BandTable', bandTableLit(lang, e.band)));
  // ANIM-b1: the animation tables, one typed constant per table record.
  let anim = '';
  if (e.anim !== undefined) {
    if (e.anim.assignments !== sp.assignments.length) throw new StateEmitError(`${e.id}: the animation tables hold ${e.anim.assignments} assignments, the state program ${sp.assignments.length}`);
    const t = animTablesLit(lang, e.anim, `${p}Anim`);
    out.push(...t.decls);
    out.push(decl(`${p}AnimTables`, 'AnimTables', t.expr));
    anim = lang === 'swift' ? `, anim: ${p}AnimTables` : `, ${p}AnimTables`;
  }
  if (lang === 'swift') {
    out.push(`/// A fresh runtime of state program ${commentText(e.id)} at its initial assignment.`);
    out.push(`public func ${p}Machine() -> DragonStateMachine {\n  return DragonStateMachine(states: ${p}States, domains: ${p}Domains, base: ${p}Base, deltas: ${p}Deltas, next: ${p}Next, initial: ${sp.initial}, variants: ${list(lang, variantFns)}, skipRelayout: ${skip}, viewport: (${doubleLit(e.viewport.width)}, ${doubleLit(e.viewport.height)}), band: ${band}, initialBand: ${initialBand}${anim})\n}`);
  } else {
    out.push(`/** A fresh runtime of state program ${commentText(e.id)} at its initial assignment. */`);
    out.push(`fun ${p}Machine(): DragonStateMachine =\n  DragonStateMachine(${p}States, ${p}Domains, ${p}Base, ${p}Deltas, ${p}Next, ${sp.initial}, ${list(lang, variantFns)}, ${skip}, Pair(${doubleLit(e.viewport.width)}, ${doubleLit(e.viewport.height)}), ${band}, ${initialBand}${anim})`);
  }
  // The typed setters (decision 17): booleans for boolean domains, an enum per other domain.
  const setters = typedSetters(sp);
  const cls = e.name === undefined ? `DragonStates${k}` : `Dragon${e.name}States`;
  const body: string[] = [];
  setters.forEach((s, i) => {
    const state = sp.states[i] as StateProgram['states'][number];
    // MQ-R1 (T067 R5): env#band is set by the media root's size, never by the app, so it has no typed setter.
    if (state.key === BAND_KEY) return;
    if (s.boolean) {
      const t = state.domain.findIndex((v) => v === true);
      const f = state.domain.findIndex((v) => v === false);
      body.push(lang === 'swift'
        ? `  /// ${commentText(state.key)}\n  public func ${s.name}(_ v: Bool) { machine.set(${i}, v ? ${t} : ${f}) }`
        : `  /** ${commentText(state.key)} */\n  fun ${s.name}(v: Boolean) = machine.set(${i}, if (v) ${t} else ${f})`);
      return;
    }
    const en = `${cls}_${s.name.slice(4)}`;
    body.push(lang === 'swift'
      ? `  /// ${commentText(state.key)}\n  public func ${s.name}(_ v: ${en}) { machine.set(${i}, v.rawValue) }`
      : `  /** ${commentText(state.key)} */\n  fun ${s.name}(v: ${en}) = machine.set(${i}, v.ordinal)`);
    out.push(lang === 'swift'
      ? `public enum ${en}: Int { ${s.cases.map((c, j) => `case ${c} = ${j}`).join('; ')} }`
      : `enum class ${en} { ${s.cases.join(', ')} }`);
  });
  out.push(lang === 'swift'
    ? `/// The typed state API of ${commentText(e.id)}.\npublic final class ${cls} {\n  public let machine = ${p}Machine()\n  public init() {}\n${body.join('\n')}\n}`
    : `/** The typed state API of ${commentText(e.id)}. */\nclass ${cls} {\n  val machine = ${p}Machine()\n${body.join('\n')}\n}`);
  // ANIM-b1 3b: a frame program's scripts are prefixes of its longest one (one per sample), so they slice one shared step table.
  const lits = e.scripts.map((sc) => sc.steps.map((st) => stepLit(lang, sp, sc.id, st)));
  const longest = lits.reduce<string[]>((a, b) => (b.length > a.length ? b : a), []);
  const shared = e.anim !== undefined && lits.length > 1 && lits.every((l) => l.every((x, i) => x === longest[i]));
  if (shared) out.push(decl(`${p}Steps`, kt ? 'List<DragonScriptStep>' : '[DragonScriptStep]', list(lang, longest)));
  e.scripts.forEach((sc, j) => {
    const n = (lits[j] as string[]).length;
    const steps = !shared ? list(lang, lits[j] as string[]) : kt ? `${p}Steps.take(${n})` : `Array(${p}Steps.prefix(${n}))`;
    // MQ-R1: a resize script starts at its own size and ends at another; the case's viewport is the one it ends at.
    const start = sc.start ?? e.viewport;
    const end = sc.viewport ?? e.viewport;
    if (lang === 'swift') {
      // An empty Swift dictionary literal is [:] (device-env's script has no expected digests).
      const digests = sc.expectedDigests.map((d) => `${doubleLit(d.dpr)}: ${q(d.sha256)}`).join(', ');
      out.push(`let ${p}Script${j} = dragonStateScriptCase(id: ${q(sc.id)}, fixture: ${q(e.fixture)}, direction: ${q(e.direction)}, compilerDigest: ${q(e.compilerDigest)}, viewport: (width: ${doubleLit(end.width)}, height: ${doubleLit(end.height)}), start: (${doubleLit(start.width)}, ${doubleLit(start.height)}), expectedDigests: [${digests === '' ? ':' : digests}], make: ${p}Machine, steps: ${steps})`);
    } else {
      const digests = sc.expectedDigests.map((d) => `${doubleLit(d.dpr)} to ${q(d.sha256)}`).join(', ');
      out.push(`val ${p}Script${j} = dragonStateScriptCase(${q(sc.id)}, ${q(e.fixture)}, ${q(e.direction)}, ${q(e.compilerDigest)}, ${doubleLit(end.width)}, ${doubleLit(end.height)}, Pair(${doubleLit(start.width)}, ${doubleLit(start.height)}), mapOf(${digests}), ::${p}Machine, ${steps})`);
    }
  });
  return out.join('\n');
}

/**
 * The generated state program sources of a backend and the script case table (dragonStateCaseTable), which the host looks cases up
 * in beside dragonCaseTable. faults plants setterSkipsRelayout in the emitted machines.
 */
export function emitStatePrograms(backend: NativeBackend, emits: readonly StateEmit[], faults: StateFaults = NO_STATE_FAULTS): GeneratedFile[] {
  const lang: Lang = backend === 'uikit' ? 'swift' : 'kotlin';
  const generated = `// GENERATED by dragon emit/runtime/state.ts (${STATE_RUNTIME_VERSION}; program ${PROGRAM_VERSIONS[backend]}). Do not edit.\n`;
  const header = lang === 'swift' ? `${generated}import UIKit\n\n` : `${generated}package dev.dragon.cases\n\nimport dev.dragon.layout.*\nimport dev.dragon.views.*\n\n`;
  const ids = emits.flatMap((e) => e.scripts.map((s) => s.id));
  if (new Set(ids).size !== ids.length) throw new StateEmitError('two case scripts share an id');
  const names = emits.flatMap((e) => (e.name === undefined ? [] : [e.name]));
  if (new Set(names).size !== names.length) throw new StateEmitError('two state programs share a name');
  const files = emits.map((e, k): GeneratedFile => {
    const file = e.name === undefined ? `DragonStates${String(k).padStart(3, '0')}` : `Dragon${e.name}States`;
    return lang === 'swift'
      ? { path: `Cases/${file}.swift`, text: `${header}${machineSource(lang, e, k, faults)}\n` }
      : { path: `kotlin/dev/dragon/cases/${file}.kt`, text: `${header}${machineSource(lang, e, k, faults)}\n` };
  });
  const scripts = emits.flatMap((e, k) => e.scripts.map((_, j) => `dragonStates${k}Script${j}`));
  files.push(lang === 'swift'
    ? { path: 'Cases/DragonStateCaseTable.swift', text: `${header}/// Every case script, in state program order.\npublic let dragonStateCaseList: [DragonStateScript] = [${scripts.join(', ')}]\n\npublic let dragonStateCaseTable: [String: DragonStateScript] = Dictionary(uniqueKeysWithValues: dragonStateCaseList.map { ($0.dragonCase.id, $0) })\n` }
    : { path: 'kotlin/dev/dragon/cases/DragonStateCaseTable.kt', text: `${header}/** Every case script, in state program order. */\nval dragonStateCaseList: List<DragonStateScript> by lazy { listOf(${scripts.join(', ')}) }\n\nval dragonStateCaseTable: Map<String, DragonStateScript> by lazy { dragonStateCaseList.associateBy { it.dragonCase.id } }\n` });
  return files;
}

// ---------------------------------------------------------------- the web attribute program

/** One assignment's class attribute per element address (null: the element carries no class). */
export type WebClassTable = ReadonlyMap<string, string | null>;

export type WebStateProgram = {
  readonly states: readonly string[];
  readonly domains: readonly (readonly string[])[];
  readonly initial: number;
  readonly next: StateProgram['next'];
  /** Every element address any assignment classes, sorted, and per assignment the class of each (null for none). */
  readonly elements: readonly string[];
  readonly classes: readonly (readonly (string | null)[])[];
};

/** The web attribute program of a state program: the class attribute of every element in every assignment. */
export function webStateProgram(sp: StateProgram, tables: readonly WebClassTable[]): WebStateProgram {
  if (tables.length !== sp.assignments.length) throw new StateEmitError(`${tables.length} class tables for ${sp.assignments.length} assignments`);
  const elements = [...new Set(tables.flatMap((t) => [...t.keys()]))].sort();
  return {
    states: sp.states.map((s) => s.key),
    domains: sp.states.map((s) => s.domain.map(valueKey)),
    initial: sp.initial,
    next: sp.next,
    elements,
    classes: tables.map((t) => elements.map((a) => t.get(a) ?? null)),
  };
}

/**
 * The web runtime as an ES module: createDragonStates(elementOf) applies the initial assignment's class attributes and returns
 * set(state, value), which validates before any mutation (every element it writes included) and rewrites only the class attributes
 * that change.
 */
export function webStateModule(w: WebStateProgram): string {
  return `// GENERATED by dragon emit/runtime/state.ts (${STATE_RUNTIME_VERSION}). Do not edit.
const P = ${JSON.stringify(w)};
export function createDragonStates(elementOf) {
  let current = P.initial;
  // Every element is looked up before any attribute is written, so a missing element fails with nothing changed.
  const apply = (from, to) => {
    const writes = [];
    P.elements.forEach((address, i) => {
      const c = P.classes[to][i];
      if (from !== null && P.classes[from][i] === c) return;
      const el = elementOf(address);
      if (el === null || el === undefined) throw new Error('dragon: no element ' + address);
      writes.push([el, c]);
    });
    for (const [el, c] of writes) if (c === null) el.removeAttribute('class'); else el.setAttribute('class', c);
  };
  apply(null, current);
  return {
    get assignment() { return current; },
    set(state, value) {
      const s = P.states.indexOf(state);
      if (s < 0) throw new Error('dragon: no state ' + state);
      const v = P.domains[s].indexOf(JSON.stringify(value));
      if (v < 0) throw new Error('dragon: ' + state + ': ' + JSON.stringify(value) + ' is not in the domain');
      const to = P.next[current][s][v];
      if (to < 0) throw new Error('dragon: ' + state + ' = ' + JSON.stringify(value) + ' is unreachable');
      apply(current, to);
      current = to;
    },
  };
}
`;
}
