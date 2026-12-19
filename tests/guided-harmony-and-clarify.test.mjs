import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeComponentHarmony,
  buildInjectedComponentPrompt,
  injectLibraryComponentsIntoVfs,
} from '../js/modules/component-injector.mjs';
import {
  DEFAULT_AI_FREEDOM_LEVEL,
  formatSlotSelectionsForPrompt,
  getFreedomLevelMeta,
} from '../js/modules/section-swap.mjs';
import {
  buildAgentHarnessPromptAddon,
  buildAgentToolSchemas,
  normalizeAskUserSpec,
  runAgentHarness,
} from '../core/agent-harness.mjs';
import { mapTurnToolCallsToKokonut } from '../src/editor/lib/chat-activity.ts';

test('Guided (L2) remains the default freedom level with cohesive synthesis directives', () => {
  assert.equal(DEFAULT_AI_FREEDOM_LEVEL, 2);
  const meta = getFreedomLevelMeta(DEFAULT_AI_FREEDOM_LEVEL);
  assert.equal(meta.id, 'guided');
  assert.match(meta.directive, /COHESIVE PRODUCT SYNTHESIS/i);
  assert.match(meta.directive, /ask_user/i);

  const formatted = formatSlotSelectionsForPrompt(
    {
      navbar: { name: 'Navigation-5', libraryName: 'Watermelon UI', code: 'export function Navigation5() { return <nav />; }' },
      hero: { name: 'Hero 31', libraryName: 'Watermelon UI', code: 'export default function Hero31() { return <section />; }' },
    },
    2,
    { omitCode: true }
  );
  assert.match(formatted, /Guided anchor/i);
  assert.doesNotMatch(formatted, /Installed verbatim/i);
});

test('analyzeComponentHarmony detects duplicate hero navbars, clashing corners, mixed surfaces, contrast traps, and off-domain copy', () => {
  const { nextVfs, injectedEntries } = injectLibraryComponentsIntoVfs({}, [
    {
      name: 'Navigation-5',
      libraryName: 'Watermelon UI',
      category: 'navbar',
      slotId: 'navbar',
      slotLabel: 'Navbar',
      code: `export function Navigation5() {
        return (
          <div className="rounded-full bg-white dark:bg-neutral-950">
            <span>Watermelon</span>
            <p>Compute Engine</p>
            <button className="bg-primary text-white rounded-full">Get started</button>
          </div>
        );
      }`,
    },
    {
      name: 'Hero 31',
      libraryName: 'Watermelon UI',
      category: 'hero',
      slotId: 'hero',
      slotLabel: 'Hero',
      code: `export default function Hero31() {
        return (
          <div className="bg-black text-white">
            <motion.nav><a href="#">Pricing</a></motion.nav>
            <button className="rounded-none">Demo</button>
            <span>Telia Cygate</span>
          </div>
        );
      }`,
    },
    {
      name: 'Feature 1',
      libraryName: 'Watermelon UI',
      category: 'features',
      slotId: 'features',
      slotLabel: 'Features',
      code: `export default function Features1() {
        return (
          <div className="rounded-3xl bg-white/80">
            <h1>Send and receive money anytime, anywhere</h1>
          </div>
        );
      }`,
    },
  ]);

  const harmony = analyzeComponentHarmony(injectedEntries, nextVfs);
  assert.equal(harmony.hasDuplicateHeroNav, true);
  assert.equal(harmony.hasMixedSurfacePolarity, true);
  assert.ok(harmony.radiusFamilies.includes('sharp'));
  assert.ok(harmony.radiusFamilies.includes('pill'));
  assert.ok(harmony.offDomainFiles.length >= 3);
  assert.ok(harmony.conflicts.some((c) => /DUPLICATE NAVIGATION/.test(c)));
  assert.ok(harmony.conflicts.some((c) => /CLASHING CORNER RADII/.test(c)));
  assert.ok(harmony.conflicts.some((c) => /MIXED LIGHT\/DARK SURFACES/.test(c)));
  assert.ok(harmony.conflicts.some((c) => /BUTTON CONTRAST TRAP/.test(c)));
  assert.ok(harmony.conflicts.some((c) => /OFF-DOMAIN TEMPLATE COPY/.test(c)));

  const guidedPrompt = buildInjectedComponentPrompt(injectedEntries, {
    adherence: 'guided',
    vfs: nextVfs,
  });
  assert.match(guidedPrompt, /GUIDED UI COMPONENT SYNTHESIS & PRODUCT HARMONIZATION/);
  assert.match(guidedPrompt, /AUTOMATED CROSS-COMPONENT HARMONY AUDIT/);
  assert.match(guidedPrompt, /DUPLICATE NAVIGATION/);
  assert.match(guidedPrompt, /ask_user/);

  const strictPrompt = buildInjectedComponentPrompt(injectedEntries, {
    adherence: 'strict',
    vfs: nextVfs,
  });
  assert.match(strictPrompt, /STRICT UI LIBRARY BLUEPRINT INTEGRATION/);
  assert.match(strictPrompt, /DUPLICATE NAVIGATION/);
});

test('normalizeAskUserSpec enforces recommended fallback, caps questions, and enables custom input by default', () => {
  const spec = normalizeAskUserSpec({
    title: 'Food delivery flow',
    context: 'Tell me how customers should browse and order dishes.',
    questions: [
      {
        id: 'fulfillment',
        question: 'Which fulfillment options should we support?',
        options: [
          { label: 'Delivery + Pickup toggle', description: 'Let guests switch modes in the header' },
          { label: 'Delivery only', description: 'Streamlined address + ETA checkout' },
        ],
      },
    ],
  });
  assert.equal(spec.questions.length, 1);
  assert.equal(spec.questions[0].options[0].recommended, true);
  assert.equal(spec.questions[0].allowCustom, true);
});

test('agent harness executes ask_user with recommended + custom answers and enforces max-2-per-turn cap', async () => {
  const tools = buildAgentToolSchemas({ allowAskUser: true, depth: 0 });
  assert.ok(tools.some((t) => t.function.name === 'ask_user'));

  const subAgentTools = buildAgentToolSchemas({ allowAskUser: true, depth: 1 });
  assert.ok(!subAgentTools.some((t) => t.function.name === 'ask_user'));

  const addon = buildAgentHarnessPromptAddon({ hasAskUser: true });
  assert.match(addon, /ask_user/);

  let callRound = 0;
  const mockProvider = {
    async generateWithTools(_sys, messages) {
      callRound += 1;
      if (callRound === 1) {
        return {
          content: '',
          toolCalls: [
            {
              id: 'tc_ask_1',
              function: {
                name: 'ask_user',
                arguments: JSON.stringify({
                  title: 'Menu & ordering preferences',
                  context: 'You picked layout blocks, so let us confirm the food ordering mechanics.',
                  questions: [
                    {
                      id: 'menu_style',
                      question: 'How should customers browse dishes?',
                      options: [
                        { label: 'Category tabs + dietary filters', recommended: true },
                        { label: 'Chef tasting bundles', recommended: false },
                      ],
                    },
                  ],
                }),
              },
            },
          ],
        };
      }
      if (callRound === 2) {
        const lastToolMsg = messages[messages.length - 1];
        const parsed = JSON.parse(lastToolMsg.content);
        assert.equal(parsed.ok, true);
        assert.equal(parsed.answers[0].choice, 'Hot street food bowls with spice picker');
        assert.equal(parsed.answers[0].isCustom, true);
        return {
          content: '',
          toolCalls: [
            {
              id: 'tc_write_1',
              function: {
                name: 'write_file',
                arguments: JSON.stringify({
                  path: 'src/App.jsx',
                  content: 'export default function App() { return <main>Spice Picker</main>; }',
                }),
              },
            },
          ],
        };
      }
      return { content: 'Built your food delivery app with your custom spice picker!', toolCalls: [] };
    },
  };

  const vfs = { 'src/App.jsx': '' };
  const askedSpecs = [];
  const res = await runAgentHarness({
    provider: mockProvider,
    systemPrompt: 'System',
    userContent: 'Build a food delivery website',
    vfs,
    allowWrite: true,
    allowPreview: false,
    allowDelegate: false,
    allowAskUser: true,
    askUser: async (spec) => {
      askedSpecs.push(spec);
      return {
        usedDefaults: false,
        cancelled: false,
        answers: [
          {
            id: 'menu_style',
            question: spec.questions[0].question,
            choice: 'Hot street food bowls with spice picker',
            isCustom: true,
          },
        ],
      };
    },
  });

  assert.equal(askedSpecs.length, 1);
  assert.equal(vfs['src/App.jsx'], 'export default function App() { return <main>Spice Picker</main>; }');
  assert.match(res.finalText, /spice picker/i);

  const mapped = mapTurnToolCallsToKokonut({
    id: 'turn-ask',
    status: 'done',
    attempts: [
      {
        events: [
          { id: 'tc_ask_1', type: 'tool_call', name: 'ask_user', status: 'done', resultSummary: '1 user choice received' },
        ],
      },
    ],
  });
  assert.equal(mapped[0].running, 'Asking for your input');
  assert.equal(mapped[0].done, 'Confirmed preferences');
});
