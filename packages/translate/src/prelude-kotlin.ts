// The Kotlin prelude: the same audited helpers as the Swift prelude (native-strategy.md sections 1.4-1.6). Planted faults swap one
// helper for the platform shortcut it exists to avoid; each has a Swift counterpart in prelude-swift.ts.
import type { PreludeFault } from './faults.ts';

export function kotlinPrelude(fault: PreludeFault | null): string {
  const round = fault === 'platform-round'
    ? 'fun jsRound(x: Double): Double = kotlin.math.round(x)'
    : `/** ECMA-262 Math.round: halves toward +infinity, -0 kept for -0.5 <= x < 0 (kotlin.math.round rounds halves to even). */
fun jsRound(x: Double): Double {
  if (x.isNaN() || x.isInfinite()) return x
  if (x >= -0.5 && x < 0.0) return -0.0
  val r = kotlin.math.floor(x)
  return if (x - r >= 0.5) r + 1.0 else r
}`;
  const strKey = fault === 'canonical-equality'
    ? `fun jsStrKey(s: String): String = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFC)
fun jsStrEq(a: String, b: String): Boolean = jsStrKey(a) == jsStrKey(b)`
    : `/** Kotlin String equality is UTF-16 code-unit equality, as in JS. */
@Suppress("NOTHING_TO_INLINE") inline fun jsStrKey(s: String): String = s
@Suppress("NOTHING_TO_INLINE") inline fun jsStrEq(a: String, b: String): Boolean = a == b`;
  const codePoints = fault === 'character-iteration'
    ? `fun jsCodePoints(s: String): JsArray<String> {
  val out = JsArray<String>()
  for (c in s) out.add(c.toString())
  return out
}`
    : `/** for...of over a string: code points, a lone surrogate as itself (ECMA-262 CodePointAt). */
fun jsCodePoints(s: String): JsArray<String> {
  val out = JsArray<String>()
  var i = 0
  while (i < s.length) {
    val c = s[i]
    if (c.isHighSurrogate() && i + 1 < s.length && s[i + 1].isLowSurrogate()) {
      out.add(s.substring(i, i + 2))
      i += 2
    } else {
      out.add(c.toString())
      i += 1
    }
  }
  return out
}`;
  const sort = fault === 'unstable-sort'
    ? `fun <T> jsSort(a: JsArray<T>, cmp: (T, T) -> Double): JsArray<T> {
  var i = 0
  while (i < a.size) {
    var m = i
    var j = i + 1
    while (j < a.size) { if (cmp(a[m], a[j]) > 0.0) m = j; j++ }
    if (m != i) { val t = a[i]; a[i] = a[m]; a[m] = t }
    i++
  }
  return a
}`
    : `/** Array.prototype.sort with a comparator: a stable merge sort, as ECMA-262 requires; NaN compares as 0. */
fun <T> jsSort(a: JsArray<T>, cmp: (T, T) -> Double): JsArray<T> {
  if (a.size < 2) return a
  var v = ArrayList<T>(a)
  var tmp = ArrayList<T>(a)
  var width = 1
  while (width < v.size) {
    var lo = 0
    while (lo < v.size) {
      val mid = minOf(lo + width, v.size)
      val hi = minOf(lo + 2 * width, v.size)
      var i = lo
      var j = mid
      var k = lo
      while (i < mid && j < hi) {
        if (cmp(v[i], v[j]) > 0.0) { tmp[k] = v[j]; j++ } else { tmp[k] = v[i]; i++ }
        k++
      }
      while (i < mid) { tmp[k] = v[i]; i++; k++ }
      while (j < hi) { tmp[k] = v[j]; j++; k++ }
      lo += 2 * width
    }
    val t = v
    v = tmp
    tmp = t
    width *= 2
  }
  for (x in 0 until v.size) a[x] = v[x]
  return a
}`;
  const mapKind = fault === 'unordered-map' ? 'HashMap' : 'LinkedHashMap';
  return `package dev.dragon.layout

/** JS arrays are shared, growable references. */
typealias JsArray<T> = ArrayList<T>

/** new Error(message) and the base of every translated error class. */
open class JsError(val jsMessage: String) : RuntimeException(jsMessage)

fun jsUnreachable(): Nothing = throw IllegalStateException("unreachable: TypeScript proved this switch exhaustive")

/** A value TypeScript's narrowing or an \`as\` assertion says is present; absent is an invariant error, as JS would throw on use. */
fun <T> jsUnwrap(x: T?): T = x ?: throw JsError("undefined value where TypeScript asserted one")

// Numbers (section 1.5): IEEE binary64 everywhere (JVM strict since Java 17, JEP 306); only library functions need helpers.

@Suppress("NOTHING_TO_INLINE") inline fun jsFround(x: Double): Double = x.toFloat().toDouble()
@Suppress("NOTHING_TO_INLINE") inline fun jsTrunc(x: Double): Double = kotlin.math.truncate(x)
@Suppress("NOTHING_TO_INLINE") inline fun jsFloor(x: Double): Double = kotlin.math.floor(x)
@Suppress("NOTHING_TO_INLINE") inline fun jsCeil(x: Double): Double = kotlin.math.ceil(x)
${round}
fun jsIsInteger(x: Double): Boolean = x.isFinite() && kotlin.math.truncate(x) == x

/** ECMA-262 Number::toString for integers below 2^53; other values use the JVM's digits in JS layout (see T005 limitations). */
fun jsNumberToString(x: Double): String {
  if (x.isNaN()) return "NaN"
  if (x.isInfinite()) return if (x < 0) "-Infinity" else "Infinity"
  if (x == 0.0) return "0"
  if (jsIsInteger(x) && kotlin.math.abs(x) < 9007199254740992.0) return x.toLong().toString()
  val bd = java.math.BigDecimal(java.lang.Double.toString(kotlin.math.abs(x))).stripTrailingZeros()
  val digits = bd.unscaledValue().toString()
  val n = digits.length - bd.scale()
  val k = digits.length
  val out = when {
    k <= n && n <= 21 -> digits + "0".repeat(n - k)
    0 < n && n <= 21 -> digits.substring(0, n) + "." + digits.substring(n)
    -6 < n && n <= 0 -> "0." + "0".repeat(-n) + digits
    else -> {
      val e = n - 1
      val es = if (e < 0) "-" + (-e) else "+" + e
      if (k == 1) digits + "e" + es else digits.substring(0, 1) + "." + digits.substring(1) + "e" + es
    }
  }
  return if (x < 0) "-" + out else out
}

/** (n).toString(16) for integers. */
fun jsToStringRadix16(x: Double): String {
  if (!(jsIsInteger(x) && kotlin.math.abs(x) < 9007199254740992.0)) throw JsError("toString(16) of a non-integer is outside the subset")
  return java.lang.Long.toString(x.toLong(), 16)
}

fun jsToUpperCase(s: String): String = s.uppercase()

// Strings (section 1.6).

${strKey}

${codePoints}

/** "s".codePointAt(0). */
fun jsCodePointAt0(s: String): Double? = if (s.isEmpty()) null else s.codePointAt(0).toDouble()

// Arrays.

fun <T> jsArrayOf(vararg items: T): JsArray<T> {
  val out = JsArray<T>(items.size)
  for (x in items) out.add(x)
  return out
}

/** An array index: an integer in range, else absent (arr[1.5] and arr[-1] are undefined in JS). */
fun <T> jsAt(a: JsArray<T>, i: Double): T? = if (i >= 0.0 && i < a.size.toDouble() && kotlin.math.truncate(i) == i) a[i.toInt()] else null
fun <T> jsLength(a: JsArray<T>): Double = a.size.toDouble()
fun <T> jsPush(a: JsArray<T>, x: T): Double { a.add(x); return a.size.toDouble() }
fun <T, U> jsMap(a: JsArray<T>, f: (T) -> U): JsArray<U> {
  val n = a.size
  val out = JsArray<U>(n)
  var i = 0
  while (i < n) { out.add(f(a[i])); i++ }
  return out
}
fun <T, U> jsMapI(a: JsArray<T>, f: (T, Double) -> U): JsArray<U> {
  val n = a.size
  val out = JsArray<U>(n)
  var i = 0
  while (i < n) { out.add(f(a[i], i.toDouble())); i++ }
  return out
}
fun <T> jsForEach(a: JsArray<T>, f: (T) -> Unit) {
  val n = a.size
  var i = 0
  while (i < n && i < a.size) { f(a[i]); i++ }
}
fun <T> jsForEachI(a: JsArray<T>, f: (T, Double) -> Unit) {
  val n = a.size
  var i = 0
  while (i < n && i < a.size) { f(a[i], i.toDouble()); i++ }
}
fun <T> jsFilter(a: JsArray<T>, f: (T) -> Boolean): JsArray<T> {
  val n = a.size
  val out = JsArray<T>()
  var i = 0
  while (i < n) { val x = a[i]; if (f(x)) out.add(x); i++ }
  return out
}
fun <T> jsFind(a: JsArray<T>, f: (T) -> Boolean): T? {
  val n = a.size
  var i = 0
  while (i < n) { val x = a[i]; if (f(x)) return x; i++ }
  return null
}
fun <T> jsSome(a: JsArray<T>, f: (T) -> Boolean): Boolean {
  val n = a.size
  var i = 0
  while (i < n) { if (f(a[i])) return true; i++ }
  return false
}
fun <T, U> jsFlatMap(a: JsArray<T>, f: (T) -> JsArray<U>): JsArray<U> {
  val n = a.size
  val out = JsArray<U>()
  var i = 0
  while (i < n) { out.addAll(f(a[i])); i++ }
  return out
}
/** Array.prototype.slice(start). */
fun <T> jsSlice(a: JsArray<T>, start: Double): JsArray<T> {
  val len = a.size.toDouble()
  val s = if (start.isNaN()) 0.0 else kotlin.math.truncate(start)
  val from = if (s < 0) maxOf(len + s, 0.0) else minOf(s, len)
  return JsArray(a.subList(from.toInt(), a.size))
}
fun <T> jsReverse(a: JsArray<T>): JsArray<T> { a.reverse(); return a }
fun <T> jsCopy(a: JsArray<T>): JsArray<T> = JsArray(a)
fun <T> jsConcatArrays(parts: List<JsArray<T>>): JsArray<T> {
  val out = JsArray<T>()
  for (p in parts) out.addAll(p)
  return out
}
@Suppress("UNCHECKED_CAST")
fun <U> jsCastArray(a: JsArray<*>): JsArray<U> {
  val out = JsArray<U>(a.size)
  for (x in a) out.add(x as U)
  return out
}

// Uint8Array: one unboxed byte per element.

typealias JsBytes = ByteArray

/** new Uint8Array(length): the length truncated (NaN is 0), a negative or unallocatable one a RangeError; zero-filled. */
fun jsBytesNew(n: Double): JsBytes {
  val len = if (n.isNaN()) 0.0 else kotlin.math.truncate(n)
  if (len < 0.0 || len > Int.MAX_VALUE.toDouble()) throw JsError("Invalid typed array length")
  return ByteArray(len.toInt())
}
fun jsBytesLength(a: JsBytes): Double = a.size.toDouble()
/** An element: an integer index in range, else absent, as jsAt. */
fun jsBytesAt(a: JsBytes, i: Double): Double? = if (i >= 0.0 && i < a.size.toDouble() && kotlin.math.truncate(i) == i) (a[i.toInt()].toInt() and 0xFF).toDouble() else null
/** a[i] = v: ToUint8(v) (truncated, modulo 256; NaN and infinities are 0) at an integer index in range, else nothing. */
fun jsBytesSet(a: JsBytes, i: Double, v: Double) {
  if (!(i >= 0.0 && i < a.size.toDouble() && kotlin.math.truncate(i) == i)) return
  val r = if (v.isFinite()) kotlin.math.truncate(v) % 256.0 else 0.0
  a[i.toInt()] = (if (r < 0.0) r + 256.0 else r).toInt().toByte()
}

${sort}

// Maps (section 1.6): JS Map iterates in insertion order.

class JsStringMap<V>() {
  private val m = ${mapKind}<String, Pair<String, V>>()
  constructor(entries: List<Pair<String, V>>) : this() { for ((k, v) in entries) set(k, v) }
  fun get(k: String): V? = m[jsStrKey(k)]?.second
  fun has(k: String): Boolean = m.containsKey(jsStrKey(k))
  fun set(k: String, v: V): JsStringMap<V> {
    val key = jsStrKey(k)
    val old = m[key]
    m[key] = Pair(old?.first ?: k, v)
    return this
  }
  fun entries(): List<Pair<String, V>> = m.values.toList()
}

/** A key compared by identity. */
class JsIdKey(val o: Any) {
  override fun equals(other: Any?): Boolean = other is JsIdKey && other.o === o
  override fun hashCode(): Int = System.identityHashCode(o)
}

class JsObjectMap<K : Any, V>() {
  private val m = ${mapKind}<JsIdKey, Pair<K, V>>()
  fun get(k: K): V? = m[JsIdKey(k)]?.second
  fun has(k: K): Boolean = m.containsKey(JsIdKey(k))
  fun set(k: K, v: V): JsObjectMap<K, V> {
    m[JsIdKey(k)] = Pair(k, v)
    return this
  }
  fun entries(): List<Pair<K, V>> = m.values.toList()
}
`;
}

/** Host helpers of the translated harness. */
export function kotlinHost(): string {
  return `package dev.dragon.layout

/** The IEEE bit pattern of a double as 16 lowercase hex digits. */
fun hostBitsHex(x: Double): String = java.lang.Long.toHexString(x.toRawBits()).padStart(16, '0')

fun hostHexBits(s: String): Double {
  if (s.length != 16 || !s.all { it in '0'..'9' || it in 'a'..'f' }) throw JsError("bad bit pattern")
  return Double.fromBits(java.lang.Long.parseUnsignedLong(s, 16))
}

/** A JSON number token, correctly rounded (as JSON.parse). */
fun hostParseNumber(s: String): Double = s.toDouble()

fun hostFromCodePoints(cps: JsArray<Double>): String {
  val sb = StringBuilder()
  for (c in cps) sb.appendCodePoint(c.toInt())
  return sb.toString()
}

/**
 * harness/host.ts scanJson: a JSON text read flat, in pre-order (ops 0 null, 1 true, 2 false, 3 number, 4 string, 5 and 6 an
 * array, 7 and 8 an object, 9 where it stops being JSON), its strings and numbers appended to strs and nums in order.
 */
fun hostScanJson(text: String, strs: JsArray<String>, nums: JsArray<Double>): JsArray<Double> {
  val cps = IntArray(text.length)
  var n = 0
  var i = 0
  while (i < text.length) {
    val c = text[i]
    if (c.isHighSurrogate() && i + 1 < text.length && text[i + 1].isLowSurrogate()) {
      cps[n++] = Character.toCodePoint(c, text[i + 1])
      i += 2
    } else {
      cps[n++] = c.code
      i += 1
    }
  }
  val scan = HostJsonScan(cps, n)
  try {
    scan.value()
    scan.skipWs()
    if (scan.pos != n) throw HostJsonFault("trailing characters")
  } catch (fault: HostJsonFault) {
    scan.ops.add(HOST_JSON_OPS[9])
    scan.strs.add(fault.detail)
  }
  strs.addAll(scan.strs)
  nums.addAll(scan.nums)
  return scan.ops
}

private class HostJsonFault(val detail: String) : Exception(detail)

/** The ops boxed once (10, a shared value, only in a scanned plan): a plan reads to millions of ops, and a box per op would be most of the memory reading it takes. */
private val HOST_JSON_OPS: Array<Double> = Array(11) { it.toDouble() }

private class HostJsonScan(private val cps: IntArray, private val count: Int) {
  var pos = 0
  /** Sized for a text of short values (an op per 4 code points), so a big plan is not copied as it grows. */
  val ops = JsArray<Double>(count / 4 + 16)
  val strs = JsArray<String>()
  val nums = JsArray<Double>()

  private fun peek(k: Int = 0): Int = if (pos + k < count) cps[pos + k] else -1

  fun skipWs() {
    while (true) {
      val c = peek()
      if (c != 0x20 && c != 0x09 && c != 0x0A && c != 0x0D) return
      pos++
    }
  }

  private fun expect(cp: Int) {
    if (peek() != cp) throw HostJsonFault("expected U+" + Integer.toHexString(cp) + " at " + pos)
    pos++
  }

  private fun isDigit(c: Int): Boolean = c in 0x30..0x39

  private fun hex4(): Int {
    var v = 0
    repeat(4) {
      val c = peek()
      val d = when {
        isDigit(c) -> c - 0x30
        c in 0x61..0x66 -> c - 0x61 + 10
        c in 0x41..0x46 -> c - 0x41 + 10
        else -> throw HostJsonFault("bad hex digit")
      }
      v = v * 16 + d
      pos++
    }
    return v
  }

  private fun string(): String {
    expect(0x22)
    val out = StringBuilder()
    while (true) {
      val ch = peek()
      if (ch == -1) throw HostJsonFault("unterminated string")
      pos++
      if (ch == 0x22) return out.toString()
      if (ch < 0x20) throw HostJsonFault("control character in string")
      if (ch != 0x5C) {
        out.appendCodePoint(ch)
        continue
      }
      val e = peek()
      pos++
      when (e) {
        0x22, 0x5C, 0x2F -> out.append(e.toChar())
        0x62 -> out.append(0x08.toChar())
        0x66 -> out.append(0x0C.toChar())
        0x6E -> out.append(0x0A.toChar())
        0x72 -> out.append(0x0D.toChar())
        0x74 -> out.append(0x09.toChar())
        0x75 -> {
          val hi = hex4()
          if (hi in 0xD800..0xDBFF && peek() == 0x5C && peek(1) == 0x75) {
            pos += 2
            val lo = hex4()
            if (lo !in 0xDC00..0xDFFF) throw HostJsonFault("lone surrogate")
            out.appendCodePoint((hi - 0xD800) * 0x400 + (lo - 0xDC00) + 0x10000)
          } else if (hi in 0xD800..0xDFFF) {
            throw HostJsonFault("lone surrogate")
          } else {
            out.append(hi.toChar())
          }
        }
        else -> throw HostJsonFault("bad escape")
      }
    }
  }

  private fun digits() {
    if (!isDigit(peek())) throw HostJsonFault("digit expected")
    while (isDigit(peek())) pos++
  }

  /** A JSON number token, correctly rounded as JSON.parse reads it (as hostParseNumber). */
  private fun number(): Double {
    val start = pos
    if (peek() == 0x2D) pos++
    if (peek() == 0x30) pos++ else digits()
    if (peek() == 0x2E) {
      pos++
      digits()
    }
    if (peek() == 0x65 || peek() == 0x45) {
      pos++
      if (peek() == 0x2B || peek() == 0x2D) pos++
      digits()
    }
    val sb = StringBuilder(pos - start)
    for (k in start until pos) sb.append(cps[k].toChar())
    return sb.toString().toDouble()
  }

  private fun word(w: IntArray) {
    for (cp in w) expect(cp)
  }

  fun value() {
    skipWs()
    val ch = peek()
    if (ch == 0x7B) {
      pos++
      ops.add(HOST_JSON_OPS[7])
      skipWs()
      if (peek() == 0x7D) {
        pos++
        ops.add(HOST_JSON_OPS[8])
        return
      }
      while (true) {
        skipWs()
        val key = string()
        ops.add(HOST_JSON_OPS[4])
        strs.add(key)
        skipWs()
        expect(0x3A)
        value()
        skipWs()
        if (peek() == 0x2C) {
          pos++
          continue
        }
        expect(0x7D)
        ops.add(HOST_JSON_OPS[8])
        return
      }
    }
    if (ch == 0x5B) {
      pos++
      ops.add(HOST_JSON_OPS[5])
      skipWs()
      if (peek() == 0x5D) {
        pos++
        ops.add(HOST_JSON_OPS[6])
        return
      }
      while (true) {
        value()
        skipWs()
        if (peek() == 0x2C) {
          pos++
          continue
        }
        expect(0x5D)
        ops.add(HOST_JSON_OPS[6])
        return
      }
    }
    when (ch) {
      0x22 -> {
        val s = string()
        ops.add(HOST_JSON_OPS[4])
        strs.add(s)
      }
      0x74 -> {
        word(intArrayOf(0x74, 0x72, 0x75, 0x65))
        ops.add(HOST_JSON_OPS[1])
      }
      0x66 -> {
        word(intArrayOf(0x66, 0x61, 0x6C, 0x73, 0x65))
        ops.add(HOST_JSON_OPS[2])
      }
      0x6E -> {
        word(intArrayOf(0x6E, 0x75, 0x6C, 0x6C))
        ops.add(HOST_JSON_OPS[0])
      }
      else -> {
        val v = number()
        ops.add(HOST_JSON_OPS[3])
        nums.add(v)
      }
    }
  }
}

/**
 * harness/plan-scan.ts readMarklessPlanScan: a plan the build read flat, as harness_parseMarklessPlanScanned takes it; its
 * strings, numbers and places are appended to strs, nums and places, and its ops returned.
 */
fun hostReadPlanScan(bytes: ByteArray, strs: JsArray<String>, nums: JsArray<Double>, places: JsArray<Double>): JsArray<Double> {
  val b = java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.LITTLE_ENDIAN)
  if (bytes.size < 28 || String(bytes, 0, 4, Charsets.US_ASCII) != "DMPS") throw JsError("not a scanned Markless plan")
  if (b.getInt(4) != 1 && b.getInt(4) != 2) throw JsError("scanned plan version " + b.getInt(4) + ", this reader reads 1 and 2")
  val values = b.getInt(8)
  val numbers = b.getInt(12)
  val uses = b.getInt(16)
  val placeCount = b.getInt(20)
  val distinct = b.getInt(24)
  val ops = JsArray<Double>(values)
  for (i in 0 until values) ops.add(HOST_JSON_OPS[bytes[28 + i].toInt()])
  val numbersAt = (28 + values + 7) and 7.inv()
  nums.ensureCapacity(nums.size + numbers)
  for (i in 0 until numbers) nums.add(b.getDouble(numbersAt + i * 8))
  val usesAt = numbersAt + numbers * 8
  val placesAt = usesAt + uses * 4
  places.ensureCapacity(places.size + placeCount)
  for (i in 0 until placeCount) places.add(b.getInt(placesAt + i * 4).toDouble())
  val tableAt = placesAt + placeCount * 4
  val table = arrayOfNulls<String>(distinct)
  var at = tableAt + distinct * 4
  for (i in 0 until distinct) {
    val n = b.getInt(tableAt + i * 4)
    table[i] = String(bytes, at, n, Charsets.UTF_8)
    at += n
  }
  strs.ensureCapacity(strs.size + uses)
  for (i in 0 until uses) strs.add(table[b.getInt(usesAt + i * 4)]!!)
  return ops
}
`;
}
