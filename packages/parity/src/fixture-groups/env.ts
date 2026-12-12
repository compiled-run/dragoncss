// Fixture group env (ENV-SAFE): css-env-1 env(safe-area-inset-*) and env(titlebar-area-*). The rejects join the parity corpus. The
// layout fixtures run in env-run.ts (ENV_FIXTURES): Chrome renders them under Emulation.setSafeAreaInsetsOverride, and
// linux-dragon-layout lays out the native lowering with the same insets, which a native mount reads from its container
// (dragonSafeArea). Each names the insets it is captured with, in whole CSS px (the override takes integers only), and the titlebar
// area its layout input carries: Chrome never defines the titlebar-area names here, so a fixture with an area is rendered with each
// env(titlebar-area-*) replaced by that area's px value (env-run.ts substituteTitlebarArea), which Chrome substitutes before parsing.
import type { TitlebarArea } from '@dragon/layout';
import type { FixtureSpec } from '../fixtures.ts';
import { layout, reject } from './define.ts';

/** The safe-area insets Chrome reports to a fixture, in CSS px. */
export type SafeAreaInsets = { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };

/** A web-only env() fixture, the insets it is rendered with, and its titlebar area, or null for none (each name's fallback). */
export type EnvFixture = { readonly spec: FixtureSpec; readonly safeArea: SafeAreaInsets; readonly titlebarArea: TitlebarArea | null };

const NO_INSETS: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const envFixture = (id: string, safeArea: SafeAreaInsets, titlebarArea: TitlebarArea | null = null): EnvFixture => ({ spec: layout(id, ['ltr', 'rtl']), safeArea, titlebarArea });

export const ENV_FIXTURES: readonly EnvFixture[] = [
  // An iPhone in portrait: a status bar and a home indicator.
  envFixture('env-safe-area-portrait', { top: 47, right: 0, bottom: 34, left: 0 }),
  // The same phone in landscape: the notch and the rounded corners on both sides.
  envFixture('env-safe-area-landscape', { top: 0, right: 47, bottom: 21, left: 47 }),
  // Chrome's default: every inset is 0 and a fallback is never used.
  envFixture('env-safe-area-zero', { top: 0, right: 0, bottom: 0, left: 0 }),
  // Four different insets, so a side read from the wrong inset shows.
  envFixture('env-safe-area-math', { top: 13, right: 7, bottom: 29, left: 3 }),
  // No titlebar area (a browser tab, a phone, full screen): every titlebar-area name takes its fallback, as Chrome renders it.
  envFixture('env-titlebar-area-fallback', NO_INSETS),
  // A Mac window with its controls hidden in the content: four different values, none equal to a fallback, so a value read from
  // the wrong name or a fallback taken in its place shows.
  envFixture('env-titlebar-area-defined', NO_INSETS, { x: 78, y: 4, width: 1022, height: 38 }),
];

export const ENV: readonly FixtureSpec[] = [
  reject('reject-env-unknown-fallback', 'DRAGON_UNSUPPORTED_VALUE', 'env(nope, 5px)', 'width: env(nope,5px) is unsupported: env(nope) is not a safe-area inset or titlebar-area value, so Chrome uses its fallback'),
  reject('reject-env-keyboard', 'DRAGON_UNSUPPORTED_VALUE', 'env(keyboard-inset-height, 0px)', 'padding-bottom: env(keyboard-inset-height,0px) is unsupported: env(keyboard-inset-height) reads the on-screen keyboard'),
  reject('reject-env-titlebar-no-fallback', 'DRAGON_UNSUPPORTED_VALUE', 'env(titlebar-area-x)', 'padding-left: env(titlebar-area-x) is unsupported: env(titlebar-area-x) has no fallback'),
  reject('reject-env-titlebar-percent-fallback', 'DRAGON_UNSUPPORTED_VALUE', 'env(titlebar-area-width, 100%)', 'width: env(titlebar-area-width,100%) is unsupported: a titlebar-area fallback is supported only as one non-negative absolute length'),
  reject('reject-env-titlebar-var-fallback', 'DRAGON_UNSUPPORTED_VALUE', 'env(titlebar-area-height, var(--h))', 'height: env(titlebar-area-height,var(--h)) is unsupported: env(titlebar-area-height, var(--h)) holds var() in its fallback'),
];
