import type { SectionId } from '@/content/types';

/** The cached layout model (§9.3); built by `createLayout` in Task 31. */
export type Model = {
  H: number;
  top: number;
  A: number;
  band: { label: number; index: number; snap: number; E: number; Ep: number };
  secs: Record<SectionId, { el: HTMLElement; top: number; ruleTop: number; end: number }>;
  aboutPad: number;
};

/** The reading band to use now (`viewBand()`): the model's lines, plus its top and bottom edges (§0.3, §5.3). */
export type Band = Model['band'] & { top: number; bot: number };
