import { register } from './scenarios';
import { bootScenarios } from './scenarios/boot';
import { jumpScenarios } from './scenarios/jumps';
import { composerScenarios } from './scenarios/composer';
import { sendScenarios } from './scenarios/send';
import { boardScenarios } from './scenarios/board';

/**
 * R20 (§11.2, §11.3): the shared scenarios on WebKit, desktop at `@wk1440` and phone at `@wk390`. Scenarios that need
 * CDP are skipped by `register`. A failure here is a product bug on WebKit: fix the product, never a scenario.
 */
register([...bootScenarios, ...jumpScenarios, ...composerScenarios, ...sendScenarios, ...boardScenarios], 'webkit');
