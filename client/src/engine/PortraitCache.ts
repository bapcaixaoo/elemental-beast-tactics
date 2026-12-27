import { BEAST_DEFS } from '@ebt/shared';

/**
 * Zero-Stall Static Beast Portrait Resolver.
 * Serves pre-baked sunlit 128x128 WebP portraits generated offline by scripts/sync-assets.mjs.
 * ZERO WebGLRenderTarget, ZERO readPixels(), ZERO toDataURL(), ZERO GLB fetch on Shop Roll!
 */
class PortraitCacheClass {
  public getPortraitUrl(beastId: string): string | null {
    return BEAST_DEFS[beastId] ? `/assets/ui/portraits/${beastId}.webp` : null;
  }

  public getCached(beastId: string): string | null {
    return this.getPortraitUrl(beastId);
  }

  public requestPortrait(beastId: string): string | null {
    return this.getPortraitUrl(beastId);
  }

  // No-op lifecycle shims for API compatibility
  public attachRenderer(_renderer: unknown): void {}
  public subscribe(_fn: () => void): () => void { return () => {}; }
  public processBudgetedTick(): void {}
  public dispose(): void {}
}

export const PortraitCache = new PortraitCacheClass();
