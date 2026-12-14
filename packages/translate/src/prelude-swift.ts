// The Swift prelude: one audited helper per JavaScript library behaviour the engine relies on (native-strategy.md sections
// 1.4-1.6). Planted faults swap one helper for the platform shortcut it exists to avoid.
import type { PreludeFault } from './faults.ts';

export function swiftPrelude(fault: PreludeFault | null): string {
  const round = fault === 'platform-round'
    ? `@inline(__always) public func jsRound(_ x: Double) -> Double { x.rounded() }`
    : `/// ECMA-262 Math.round: halves toward +infinity, -0 kept for -0.5 <= x < 0.
public func jsRound(_ x: Double) -> Double {
  if x.isNaN || x.isInfinite { return x }
  if x >= -0.5 && x < 0 { return -0.0 }
  let r = x.rounded(.down)
  return (x - r >= 0.5) ? r + 1 : r
}`;
  // A string's units are hashed as one byte buffer: Array's own hash combines one unit per call, a third of a check-in layout on iOS.
  const equality = fault === 'canonical-equality'
    ? `  public static func == (a: JsString, b: JsString) -> Bool {
    if a.u.allSatisfy({ $0 < 0x80 }) && b.u.allSatisfy({ $0 < 0x80 }) { return a.u == b.u }
    return a.description == b.description
  }
  public func hash(into h: inout Hasher) { h.combine(description) }`
    : `  public static func == (a: JsString, b: JsString) -> Bool { a.u == b.u }
  public func hash(into h: inout Hasher) { h.combine(u.count); u.withUnsafeBytes { h.combine(bytes: $0) } }`;
  const codePoints = fault === 'character-iteration'
    ? `/// for...of over a string.
public func jsCodePoints(_ s: JsString) -> JsArray<JsString> {
  return JsArray(s.description.map { JsString(units: Array(String($0).utf16)) })
}`
    : `/// for...of over a string: code points, a lone surrogate as itself (ECMA-262 CodePointAt).
public func jsCodePoints(_ s: JsString) -> JsArray<JsString> {
  var out: [JsString] = []
  let u = s.u
  var i = 0
  while i < u.count {
    let c = u[i]
    if c >= 0xD800 && c <= 0xDBFF && i + 1 < u.count && u[i + 1] >= 0xDC00 && u[i + 1] <= 0xDFFF {
      out.append(JsString(units: [c, u[i + 1]]))
      i += 2
    } else {
      out.append(JsString(units: [c]))
      i += 1
    }
  }
  return JsArray(out)
}`;
  const sort = fault === 'unstable-sort'
    ? `/// Array.prototype.sort with a comparator.
@discardableResult public func jsSort<T>(_ a: JsArray<T>, _ cmp: (T, T) throws -> Double) rethrows -> JsArray<T> {
  var v = a.items
  var i = 0
  while i < v.count {
    var m = i
    var j = i + 1
    while j < v.count { if try cmp(v[m], v[j]) > 0 { m = j }; j += 1 }
    if m != i { v.swapAt(i, m) }
    i += 1
  }
  a.items = v
  return a
}`
    : `/// Array.prototype.sort with a comparator: a stable merge sort, as ECMA-262 requires; NaN compares as 0.
@discardableResult public func jsSort<T>(_ a: JsArray<T>, _ cmp: (T, T) throws -> Double) rethrows -> JsArray<T> {
  var v = a.items
  if v.count < 2 { return a }
  var tmp = v
  var width = 1
  while width < v.count {
    var lo = 0
    while lo < v.count {
      let mid = min(lo + width, v.count)
      let hi = min(lo + 2 * width, v.count)
      var i = lo, j = mid, k = lo
      while i < mid && j < hi {
        if try cmp(v[i], v[j]) > 0 { tmp[k] = v[j]; j += 1 } else { tmp[k] = v[i]; i += 1 }
        k += 1
      }
      while i < mid { tmp[k] = v[i]; i += 1; k += 1 }
      while j < hi { tmp[k] = v[j]; j += 1; k += 1 }
      lo += 2 * width
    }
    swap(&v, &tmp)
    width *= 2
  }
  a.items = v
  return a
}`;
  const maps = fault === 'unordered-map'
    ? `/// Map with string keys.
public final class JsStringMap<V> {
  var d: [JsString: V] = [:]
  public init() {}
  public init(_ entries: [(JsString, V)]) { for (k, v) in entries { d[k] = v } }
  public func get(_ k: JsString) -> V? { d[k] }
  public func has(_ k: JsString) -> Bool { d[k] != nil }
  @discardableResult public func set(_ k: JsString, _ v: V) -> JsStringMap<V> { d[k] = v; return self }
  public var entries: [(JsString, V)] { d.map { ($0.key, $0.value) } }
}

/// Map with object keys, by identity.
public final class JsObjectMap<K, V> {
  var d: [ObjectIdentifier: (K, V)] = [:]
  public init() {}
  public func get(_ k: K) -> V? { d[ObjectIdentifier(k as AnyObject)]?.1 }
  public func has(_ k: K) -> Bool { d[ObjectIdentifier(k as AnyObject)] != nil }
  @discardableResult public func set(_ k: K, _ v: V) -> JsObjectMap<K, V> { d[ObjectIdentifier(k as AnyObject)] = (k, v); return self }
  public var entries: [(K, V)] { d.values.map { ($0.0, $0.1) } }
}`
    : `/// Map with string keys: insertion-ordered, keyed by code units.
public final class JsStringMap<V> {
  var keys: [JsString] = []
  var values: [V] = []
  // Up to 8 keys are compared in order: a hash table per small map was 11 of 15 samples of building a plan's trees on iOS.
  var index: [JsString: Int]? = nil
  public init() {}
  public init(_ entries: [(JsString, V)]) { for (k, v) in entries { set(k, v) } }
  @inline(__always) func at(_ k: JsString) -> Int? {
    if let index { return index[k] }
    for i in keys.indices where keys[i] == k { return i }
    return nil
  }
  public func get(_ k: JsString) -> V? { if let i = at(k) { return values[i] }; return nil }
  public func has(_ k: JsString) -> Bool { at(k) != nil }
  @discardableResult public func set(_ k: JsString, _ v: V) -> JsStringMap<V> {
    if let i = at(k) { values[i] = v; return self }
    keys.append(k)
    values.append(v)
    if index != nil { index![k] = keys.count - 1 }
    else if keys.count > 8 { index = Dictionary(uniqueKeysWithValues: keys.enumerated().map { ($1, $0) }) }
    return self
  }
  public var entries: [(JsString, V)] { Array(zip(keys, values)) }
}

/// Map with object keys: insertion-ordered, keyed by identity.
public final class JsObjectMap<K, V> {
  var keys: [K] = []
  var values: [V] = []
  var index: [ObjectIdentifier: Int] = [:]
  public init() {}
  public func get(_ k: K) -> V? { if let i = index[ObjectIdentifier(k as AnyObject)] { return values[i] }; return nil }
  public func has(_ k: K) -> Bool { index[ObjectIdentifier(k as AnyObject)] != nil }
  @discardableResult public func set(_ k: K, _ v: V) -> JsObjectMap<K, V> {
    let id = ObjectIdentifier(k as AnyObject)
    if let i = index[id] { values[i] = v } else { index[id] = keys.count; keys.append(k); values.append(v) }
    return self
  }
  public var entries: [(K, V)] { Array(zip(keys, values)) }
}`;
  return `/// A JavaScript string: UTF-16 code units, compared and hashed by code unit (Swift String equality is canonical equivalence).
public struct JsString: Hashable, CustomStringConvertible {
  public var u: [UInt16]
  public init(_ s: String) { u = Array(s.utf16) }
  public init(units: [UInt16]) { u = units }
  public var description: String { String(decoding: u, as: UTF16.self) }
${equality}
  public static func + (a: JsString, b: JsString) -> JsString { JsString(units: a.u + b.u) }
  public static func += (a: inout JsString, b: JsString) { a.u.append(contentsOf: b.u) }
}

public func jsConcat(_ parts: JsString...) -> JsString {
  var u: [UInt16] = []
  for p in parts { u.append(contentsOf: p.u) }
  return JsString(units: u)
}

/// new Error(message) and the base of every translated error class.
open class JsError: Error, CustomStringConvertible {
  public let message: JsString
  public init(message: JsString) { self.message = message }
  public var description: String { message.description }
}

@inline(never) public func jsUnreachable() -> Never { fatalError("unreachable: TypeScript proved this switch exhaustive") }

/// A value TypeScript's narrowing or an \`as\` assertion says is present; absent is an invariant error, as JS would throw on use.
@inline(__always) public func jsUnwrap<T>(_ x: T?) throws -> T {
  guard let v = x else { throw JsError(message: JsString("undefined value where TypeScript asserted one")) }
  return v
}

@inline(__always) public func jsPostInc(_ x: inout Double, _ d: Double) -> Double {
  let old = x
  x += d
  return old
}

// Numbers (section 1.5): IEEE binary64 everywhere; only library functions need helpers.

@inline(__always) public func jsFround(_ x: Double) -> Double { Double(Float(x)) }
@inline(__always) public func jsTrunc(_ x: Double) -> Double { x.rounded(.towardZero) }
@inline(__always) public func jsFloor(_ x: Double) -> Double { x.rounded(.down) }
@inline(__always) public func jsCeil(_ x: Double) -> Double { x.rounded(.up) }
${round}
@inline(__always) public func jsIsInteger(_ x: Double) -> Bool { x.isFinite && x.rounded(.towardZero) == x }

/// ECMA-262 Number::toString for integers below 2^53; other values use Swift's shortest round-trip digits in JS layout.
public func jsNumberToString(_ x: Double) -> JsString {
  if x.isNaN { return JsString("NaN") }
  if x.isInfinite { return JsString(x < 0 ? "-Infinity" : "Infinity") }
  if x == 0 { return JsString("0") }
  if jsIsInteger(x) && abs(x) < 9007199254740992 { return JsString(String(Int64(x))) }
  var s = String(x.magnitude)
  var exp = 0
  if let e = s.firstIndex(where: { $0 == "e" || $0 == "E" }) {
    exp = Int(String(s[s.index(after: e)...].filter { $0 != "+" })) ?? 0
    s = String(s[..<e])
  }
  let parts = s.split(separator: ".", omittingEmptySubsequences: false)
  let intPart = String(parts[0])
  let frac = parts.count > 1 ? String(parts[1]) : ""
  var digits = intPart + frac
  var n = intPart.count + exp
  while digits.hasPrefix("0") && digits.count > 1 { digits.removeFirst(); n -= 1 }
  while digits.hasSuffix("0") && digits.count > 1 { digits.removeLast() }
  let k = digits.count
  var out: String
  if k <= n && n <= 21 { out = digits + String(repeating: "0", count: n - k) }
  else if 0 < n && n <= 21 { out = String(digits.prefix(n)) + "." + String(digits.dropFirst(n)) }
  else if -6 < n && n <= 0 { out = "0." + String(repeating: "0", count: -n) + digits }
  else {
    let e = n - 1
    let es = e < 0 ? "-" + String(-e) : "+" + String(e)
    out = k == 1 ? digits + "e" + es : String(digits.prefix(1)) + "." + String(digits.dropFirst()) + "e" + es
  }
  return JsString(x < 0 ? "-" + out : out)
}

/// (n).toString(16) for integers.
public func jsToStringRadix16(_ x: Double) throws -> JsString {
  guard jsIsInteger(x) && abs(x) < 9007199254740992 else { throw JsError(message: JsString("toString(16) of a non-integer is outside the subset")) }
  let s = String(Int64(x.magnitude), radix: 16)
  return JsString(x < 0 ? "-" + s : s)
}

public func jsToUpperCase(_ s: JsString) -> JsString { JsString(s.description.uppercased()) }

// Strings (section 1.6).

${codePoints}

/// "s".codePointAt(0).
public func jsCodePointAt0(_ s: JsString) -> Double? {
  let u = s.u
  if u.isEmpty { return nil }
  let c = u[0]
  if c >= 0xD800 && c <= 0xDBFF && u.count > 1 && u[1] >= 0xDC00 && u[1] <= 0xDFFF {
    return Double((Int(c) - 0xD800) * 0x400 + (Int(u[1]) - 0xDC00) + 0x10000)
  }
  return Double(c)
}

// Arrays: JS arrays are shared references.

public final class JsArray<T> {
  public var items: [T]
  public init(_ items: [T] = []) { self.items = items }
}

/// An array index: an integer in range, else absent (arr[1.5] and arr[-1] are undefined in JS).
@inline(__always) public func jsAt<T>(_ a: JsArray<T>, _ i: Double) -> T? {
  guard i >= 0 && i < Double(a.items.count) && i.rounded(.towardZero) == i else { return nil }
  return a.items[Int(i)]
}
@inline(__always) public func jsLength<T>(_ a: JsArray<T>) -> Double { Double(a.items.count) }
@discardableResult @inline(__always) public func jsPush<T>(_ a: JsArray<T>, _ x: T) -> Double { a.items.append(x); return Double(a.items.count) }
public func jsMap<T, U>(_ a: JsArray<T>, _ f: (T) throws -> U) rethrows -> JsArray<U> {
  let n = a.items.count
  var out: [U] = []
  out.reserveCapacity(n)
  var i = 0
  while i < n { out.append(try f(a.items[i])); i += 1 }
  return JsArray(out)
}
public func jsMapI<T, U>(_ a: JsArray<T>, _ f: (T, Double) throws -> U) rethrows -> JsArray<U> {
  let n = a.items.count
  var out: [U] = []
  out.reserveCapacity(n)
  var i = 0
  while i < n { out.append(try f(a.items[i], Double(i))); i += 1 }
  return JsArray(out)
}
public func jsForEach<T>(_ a: JsArray<T>, _ f: (T) throws -> Void) rethrows {
  let n = a.items.count
  var i = 0
  while i < n && i < a.items.count { try f(a.items[i]); i += 1 }
}
public func jsForEachI<T>(_ a: JsArray<T>, _ f: (T, Double) throws -> Void) rethrows {
  let n = a.items.count
  var i = 0
  while i < n && i < a.items.count { try f(a.items[i], Double(i)); i += 1 }
}
public func jsFilter<T>(_ a: JsArray<T>, _ f: (T) throws -> Bool) rethrows -> JsArray<T> {
  let n = a.items.count
  var out: [T] = []
  var i = 0
  while i < n { let x = a.items[i]; if try f(x) { out.append(x) }; i += 1 }
  return JsArray(out)
}
public func jsFind<T>(_ a: JsArray<T>, _ f: (T) throws -> Bool) rethrows -> T? {
  let n = a.items.count
  var i = 0
  while i < n { let x = a.items[i]; if try f(x) { return x }; i += 1 }
  return nil
}
public func jsSome<T>(_ a: JsArray<T>, _ f: (T) throws -> Bool) rethrows -> Bool {
  let n = a.items.count
  var i = 0
  while i < n { if try f(a.items[i]) { return true }; i += 1 }
  return false
}
public func jsFlatMap<T, U>(_ a: JsArray<T>, _ f: (T) throws -> JsArray<U>) rethrows -> JsArray<U> {
  let n = a.items.count
  var out: [U] = []
  var i = 0
  while i < n { out.append(contentsOf: try f(a.items[i]).items); i += 1 }
  return JsArray(out)
}
/// Array.prototype.slice(start).
public func jsSlice<T>(_ a: JsArray<T>, _ start: Double) -> JsArray<T> {
  let len = Double(a.items.count)
  let s = start.isNaN ? 0 : start.rounded(.towardZero)
  let from = s < 0 ? max(len + s, 0) : min(s, len)
  return JsArray(Array(a.items[Int(from)...]))
}
@discardableResult public func jsReverse<T>(_ a: JsArray<T>) -> JsArray<T> { a.items.reverse(); return a }
public func jsCopy<T>(_ a: JsArray<T>) -> JsArray<T> { JsArray(a.items) }
public func jsConcatArrays<T>(_ parts: [JsArray<T>]) -> JsArray<T> { JsArray(parts.flatMap { $0.items }) }
public func jsCastArray<T, U>(_ a: JsArray<T>, _ to: U.Type) -> JsArray<U> { JsArray(a.items.map { $0 as! U }) }

// Uint8Array: one unboxed byte per element, a shared reference like an array.

public final class JsBytes {
  public var items: [UInt8]
  public init(_ items: [UInt8]) { self.items = items }
}

/// new Uint8Array(length): the length truncated (NaN is 0), a negative or unallocatable one a RangeError; zero-filled.
public func jsBytesNew(_ n: Double) throws -> JsBytes {
  let len = n.isNaN ? 0 : n.rounded(.towardZero)
  guard len >= 0 && len <= Double(Int32.max) else { throw JsError(message: JsString("Invalid typed array length")) }
  return JsBytes([UInt8](repeating: 0, count: Int(len)))
}
@inline(__always) public func jsBytesLength(_ a: JsBytes) -> Double { Double(a.items.count) }
/// An element: an integer index in range, else absent, as jsAt.
@inline(__always) public func jsBytesAt(_ a: JsBytes, _ i: Double) -> Double? {
  guard i >= 0 && i < Double(a.items.count) && i.rounded(.towardZero) == i else { return nil }
  return Double(a.items[Int(i)])
}
/// a[i] = v: ToUint8(v) (truncated, modulo 256; NaN and infinities are 0) at an integer index in range, else nothing.
@inline(__always) public func jsBytesSet(_ a: JsBytes, _ i: Double, _ v: Double) {
  guard i >= 0 && i < Double(a.items.count) && i.rounded(.towardZero) == i else { return }
  let r = v.isFinite ? v.rounded(.towardZero).truncatingRemainder(dividingBy: 256) : 0
  a.items[Int(i)] = UInt8(r < 0 ? r + 256 : r)
}

${sort}

// Maps (section 1.6): JS Map iterates in insertion order; Swift Dictionary does not, so it only indexes.

${maps}
`;
}

/** Host helpers of the translated harness: bit patterns and number text. */
export function swiftHost(): string {
  return `/// The IEEE bit pattern of a double as 16 lowercase hex digits.
func hostBitsHex(_ x: Double) -> JsString {
  let s = String(x.bitPattern, radix: 16)
  return JsString(String(repeating: "0", count: 16 - s.count) + s)
}

func hostHexBits(_ s: JsString) throws -> Double {
  guard s.u.count == 16, let b = UInt64(s.description, radix: 16) else { throw JsError(message: JsString("bad bit pattern")) }
  return Double(bitPattern: b)
}

/// A JSON number token, correctly rounded (as JSON.parse).
func hostParseNumber(_ s: JsString) throws -> Double {
  guard let v = Double(s.description) else { throw JsError(message: JsString("bad number")) }
  return v
}

func hostFromCodePoints(_ cps: JsArray<Double>) -> JsString {
  var u: [UInt16] = []
  for c in cps.items {
    let v = Int(c)
    if v >= 0x10000 {
      let w = v - 0x10000
      u.append(UInt16(0xD800 + (w >> 10)))
      u.append(UInt16(0xDC00 + (w & 0x3FF)))
    } else {
      u.append(UInt16(v))
    }
  }
  return JsString(units: u)
}

/// harness/host.ts scanJson: a JSON text read flat, in pre-order (ops 0 null, 1 true, 2 false, 3 number, 4 string, 5 and 6 an
/// array, 7 and 8 an object, 9 where it stops being JSON), its strings and numbers appended to strs and nums in order.
func hostScanJson(_ text: JsString, _ strs: JsArray<JsString>, _ nums: JsArray<Double>) -> JsArray<Double> {
  let u = text.u
  var cps: [Int64] = []
  cps.reserveCapacity(u.count)
  var i = 0
  while i < u.count {
    let c = Int64(u[i])
    if c >= 0xD800 && c <= 0xDBFF && i + 1 < u.count && u[i + 1] >= 0xDC00 && u[i + 1] <= 0xDFFF {
      cps.append((c - 0xD800) * 0x400 + (Int64(u[i + 1]) - 0xDC00) + 0x10000)
      i += 2
    } else {
      cps.append(c)
      i += 1
    }
  }
  var scan = HostJsonScan(cps)
  do {
    try scan.value()
    scan.skipWs()
    if scan.pos != cps.count { throw HostJsonFault(detail: "trailing characters") }
  } catch let fault as HostJsonFault {
    scan.ops.append(9)
    scan.strs.append(JsString(fault.detail))
  } catch {}
  strs.items.append(contentsOf: scan.strs)
  nums.items.append(contentsOf: scan.nums)
  return JsArray(scan.ops)
}

private struct HostJsonFault: Error {
  let detail: String
}

private struct HostJsonScan {
  let cps: [Int64]
  var pos = 0
  var ops: [Double] = []
  var strs: [JsString] = []
  var nums: [Double] = []

  init(_ cps: [Int64]) { self.cps = cps }

  @inline(__always) func peek(_ k: Int = 0) -> Int64 { pos + k < cps.count ? cps[pos + k] : -1 }

  mutating func skipWs() {
    while true {
      let c = peek()
      guard c == 0x20 || c == 0x09 || c == 0x0A || c == 0x0D else { return }
      pos += 1
    }
  }

  mutating func expect(_ cp: Int64) throws {
    if peek() != cp { throw HostJsonFault(detail: "expected U+" + String(cp, radix: 16) + " at " + String(pos)) }
    pos += 1
  }

  @inline(__always) func isDigit(_ c: Int64) -> Bool { c >= 0x30 && c <= 0x39 }

  mutating func hex4() throws -> Int64 {
    var v: Int64 = 0
    for _ in 0..<4 {
      let c = peek()
      let d: Int64
      if isDigit(c) { d = c - 0x30 } else if c >= 0x61 && c <= 0x66 { d = c - 0x61 + 10 } else if c >= 0x41 && c <= 0x46 { d = c - 0x41 + 10 } else { throw HostJsonFault(detail: "bad hex digit") }
      v = v * 16 + d
      pos += 1
    }
    return v
  }

  static func append(_ cp: Int64, _ out: inout [UInt16]) {
    if cp >= 0x10000 {
      let w = cp - 0x10000
      out.append(UInt16(0xD800 + w / 0x400))
      out.append(UInt16(0xDC00 + w % 0x400))
    } else {
      out.append(UInt16(cp))
    }
  }

  mutating func string() throws -> JsString {
    try expect(0x22)
    var out: [UInt16] = []
    while true {
      let ch = peek()
      if ch == -1 { throw HostJsonFault(detail: "unterminated string") }
      pos += 1
      if ch == 0x22 { return JsString(units: out) }
      if ch < 0x20 { throw HostJsonFault(detail: "control character in string") }
      if ch != 0x5C {
        HostJsonScan.append(ch, &out)
        continue
      }
      let e = peek()
      pos += 1
      switch e {
      case 0x22, 0x5C, 0x2F: out.append(UInt16(e))
      case 0x62: out.append(0x08)
      case 0x66: out.append(0x0C)
      case 0x6E: out.append(0x0A)
      case 0x72: out.append(0x0D)
      case 0x74: out.append(0x09)
      case 0x75:
        let hi = try hex4()
        if hi >= 0xD800 && hi <= 0xDBFF && peek() == 0x5C && peek(1) == 0x75 {
          pos += 2
          let lo = try hex4()
          guard lo >= 0xDC00 && lo <= 0xDFFF else { throw HostJsonFault(detail: "lone surrogate") }
          HostJsonScan.append((hi - 0xD800) * 0x400 + (lo - 0xDC00) + 0x10000, &out)
        } else if hi >= 0xD800 && hi <= 0xDFFF {
          throw HostJsonFault(detail: "lone surrogate")
        } else {
          out.append(UInt16(hi))
        }
      default: throw HostJsonFault(detail: "bad escape")
      }
    }
  }

  mutating func digits() throws {
    if !isDigit(peek()) { throw HostJsonFault(detail: "digit expected") }
    while isDigit(peek()) { pos += 1 }
  }

  /// A JSON number token, correctly rounded as JSON.parse reads it (as hostParseNumber).
  mutating func number() throws -> Double {
    let start = pos
    if peek() == 0x2D { pos += 1 }
    if peek() == 0x30 { pos += 1 } else { try digits() }
    if peek() == 0x2E {
      pos += 1
      try digits()
    }
    if peek() == 0x65 || peek() == 0x45 {
      pos += 1
      if peek() == 0x2B || peek() == 0x2D { pos += 1 }
      try digits()
    }
    var token = ""
    for k in start..<pos { token.unicodeScalars.append(Unicode.Scalar(UInt8(cps[k]))) }
    return Double(token) ?? .nan
  }

  mutating func word(_ w: [Int64]) throws {
    for cp in w { try expect(cp) }
  }

  mutating func value() throws {
    skipWs()
    let ch = peek()
    if ch == 0x7B {
      pos += 1
      ops.append(7)
      skipWs()
      if peek() == 0x7D {
        pos += 1
        ops.append(8)
        return
      }
      while true {
        skipWs()
        let key = try string()
        ops.append(4)
        strs.append(key)
        skipWs()
        try expect(0x3A)
        try value()
        skipWs()
        if peek() == 0x2C {
          pos += 1
          continue
        }
        try expect(0x7D)
        ops.append(8)
        return
      }
    }
    if ch == 0x5B {
      pos += 1
      ops.append(5)
      skipWs()
      if peek() == 0x5D {
        pos += 1
        ops.append(6)
        return
      }
      while true {
        try value()
        skipWs()
        if peek() == 0x2C {
          pos += 1
          continue
        }
        try expect(0x5D)
        ops.append(6)
        return
      }
    }
    if ch == 0x22 {
      let s = try string()
      ops.append(4)
      strs.append(s)
    } else if ch == 0x74 {
      try word([0x74, 0x72, 0x75, 0x65])
      ops.append(1)
    } else if ch == 0x66 {
      try word([0x66, 0x61, 0x6C, 0x73, 0x65])
      ops.append(2)
    } else if ch == 0x6E {
      try word([0x6E, 0x75, 0x6C, 0x6C])
      ops.append(0)
    } else {
      let n = try number()
      ops.append(3)
      nums.append(n)
    }
  }
}

/// harness/plan-scan.ts readMarklessPlanScan: a plan the build read flat, as harness_parseMarklessPlanScanned takes it; its
/// strings, numbers and places are appended to strs, nums and places, and its ops returned.
func hostReadPlanScan(_ bytes: [UInt8], _ strs: JsArray<JsString>, _ nums: JsArray<Double>, _ places: JsArray<Double>) throws -> JsArray<Double> {
  func u32(_ at: Int) -> Int { Int(bytes[at]) | Int(bytes[at + 1]) << 8 | Int(bytes[at + 2]) << 16 | Int(bytes[at + 3]) << 24 }
  guard bytes.count >= 28, bytes[0] == 0x44, bytes[1] == 0x4D, bytes[2] == 0x50, bytes[3] == 0x53 else { throw JsError(message: JsString("not a scanned Markless plan")) }
  guard u32(4) == 1 || u32(4) == 2 else { throw JsError(message: JsString("scanned plan version " + String(u32(4)) + ", this reader reads 1 and 2")) }
  let values = u32(8), numbers = u32(12), uses = u32(16), placeCount = u32(20), distinct = u32(24)
  var ops: [Double] = []
  ops.reserveCapacity(values)
  for i in 0..<values { ops.append(Double(bytes[28 + i])) }
  let numbersAt = (28 + values + 7) & ~7
  nums.items.reserveCapacity(nums.items.count + numbers)
  for i in 0..<numbers { nums.items.append(Double(bitPattern: UInt64(u32(numbersAt + i * 8)) | UInt64(u32(numbersAt + i * 8 + 4)) << 32)) }
  let usesAt = numbersAt + numbers * 8
  let placesAt = usesAt + uses * 4
  places.items.reserveCapacity(places.items.count + placeCount)
  for i in 0..<placeCount { places.items.append(Double(u32(placesAt + i * 4))) }
  let tableAt = placesAt + placeCount * 4
  var table: [JsString] = []
  table.reserveCapacity(distinct)
  var at = tableAt + distinct * 4
  for i in 0..<distinct {
    let n = u32(tableAt + i * 4)
    table.append(JsString(String(decoding: bytes[at..<at + n], as: UTF8.self)))
    at += n
  }
  strs.items.reserveCapacity(strs.items.count + uses)
  for i in 0..<uses { strs.items.append(table[u32(usesAt + i * 4)]) }
  return JsArray(ops)
}
`;
}
