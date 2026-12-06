import type { Page } from '@playwright/test';
import { test, type SendReply, type Sends } from '../fixtures';

export type Ctx = { page: Page; viewport: 'desktop' | 'phone'; browser: 'chromium' | 'webkit'; sends: Sends };

export type Scenario = {
  id: string;
  criterion: string;
  route: string;
  input: 'mouse' | 'touch' | 'keyboard';
  applies: ('desktop' | 'phone')[];
  needs?: ('cdp' | 'hover')[];
  /** Applied with `test.use` inside the scenario's own describe. */
  sendReply?: SendReply;
  /** 'enable: Task N': registered as `test.fixme` until that task removes the field. */
  fixme?: string;
  run(ctx: Ctx): Promise<void>;
};

/**
 * The key that moves focus to the next link or button. Safari's default (and Playwright's WebKit) Tab skips links and
 * buttons; Option+Tab reaches them, as a Safari visitor without "Press Tab to highlight each item" does.
 */
export const tabKey = (browser: Ctx['browser']) => (browser === 'webkit' ? 'Alt+Tab' : 'Tab');

const TAG = { chromium: { desktop: '@d1440', phone: '@t390' }, webkit: { desktop: '@wk1440', phone: '@wk390' } } as const;

/**
 * One describe per scenario and one test per viewport it applies to, titled `${id} [${route} · ${input}]` and tagged
 * for its project. WebKit skips scenarios that need CDP. R20 runs exactly these lists.
 */
export function register(list: Scenario[], browser: 'chromium' | 'webkit') {
  for (const s of list) {
    if (browser === 'webkit' && s.needs?.includes('cdp')) continue;
    test.describe(s.id, () => {
      if (s.sendReply) test.use({ sendReply: s.sendReply });
      for (const viewport of s.applies) {
        const title = `${s.id} [${s.route} · ${s.input}] ${TAG[browser][viewport]}`;
        const body = async ({ page, sends }: { page: Page; sends: Sends }) => s.run({ page, viewport, browser, sends });
        if (s.fixme) test.fixme(title, body);
        else test(title, body);
      }
    });
  }
}
