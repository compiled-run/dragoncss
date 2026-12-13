import type { LU, TextMeasurer } from '@dragon/layout';
import { deviceShapedMeasurer, layout, LU_PER_PX, menuListArrows, NO_ENGINE_FAULTS, opacityAlpha8, outlineOffsetPx, outlineRings, outlineWidthPx, platformFontSize, replacedPaint, resolveBorder, resolvePadding, resolvedInput, roundedShape, runtimeImagePaint, scrollRanges, snapEdges, zoomFontSize, zoomInput } from '@dragon/layout';
import type { ExpectedEngine } from 'dragon';
import { shimFaces } from './native-shim.ts';
import { ahemFaceId, fontDataOf, hostShaper, vendoredFaceIds } from './text-shaper-host.ts';

/**
 * The device apps' measurer on the host (TXT1a-2 phase R): deviceShapedMeasurer over the FontData of every face the apps bundle
 * (Ahem and the real faces, native-shim.ts shimFaces) and the WASM HarfBuzz, as each app's bridge composes it over its own shim. A
 * fresh measurer per call: its shaped items are cached per layout. `extra`: faces an app bundles beside those, registered (registerFace).
 */
export function referenceMeasurer(extra: readonly string[] = []): TextMeasurer {
  return deviceShapedMeasurer(new Map([...shimFaces().map((f) => f.id), ...extra].map((id) => [id, fontDataOf(id)] as const)), hostShaper);
}

/** The TS engine the expected dumps are projected with: the helpers the device runs translated, and the float a platform stores. */
export function expectedEngine(): ExpectedEngine {
  return { layout, measurer: referenceMeasurer(), snapEdges, zoomInput, resolvedInput, noFaults: NO_ENGINE_FAULTS, resolveBorder, resolvePadding: (st, cb) => resolvePadding(st, cb as LU), replacedPaint, runtimeImagePaint, opacityAlpha8, luPerPx: LU_PER_PX, platformFontSize, zoomFontSize, float32: Math.fround, scrollRanges, menuListArrows, paint: { roundedShape, outlineRings, outlineWidthPx, outlineOffsetPx } };
}

/**
 * referenceMeasurer with every vendored face bundled beside Ahem, as a phase R app bundles the faces its case names: the glyph rule's
 * measurer, which lays out a real-face case's lines before reading their shaped ink (pixel-reference.ts glyphLines).
 */
export function glyphMeasurer(): TextMeasurer {
  const ids = [ahemFaceId(), ...vendoredFaceIds()];
  return deviceShapedMeasurer(new Map(ids.map((id) => [id, fontDataOf(id)] as const)), hostShaper);
}
