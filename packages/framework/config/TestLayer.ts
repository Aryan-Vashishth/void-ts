import * as fs from 'node:fs';
import { devices, type Project } from '@playwright/test';
import type { AppContext } from '../core/app/AppContext.cjs';

type App = InstanceType<typeof AppContext>;

/**
 * A test layer: a kind of test with its own folder, fixtures and runtime needs
 * (docs/decisions/0017-test-layers-are-isolated.md).
 *
 *   ui       tests/ui/       a browser; page objects and the element API (fixtures/ui.ts)
 *   api      tests/api/      no browser at all: the `request` fixture only (fixtures/api.ts)
 *   manuals  tests/manuals/  a browser; writes screen manuals into docs/, so opt-in (QA_MANUALS=1)
 *
 * A layer registers only when its folder exists, so an app without API tests has no api
 * projects. Adding a layer is a new entry in LAYERS.
 */
export class TestLayer {
  private constructor(
    readonly name: string,
    /** The app npm script that runs this layer (verified run commands use it). */
    readonly npmScript: string,
    private readonly usesBrowser: boolean,
    /** Registers only when this returns true (e.g. an opt-in env flag). */
    private readonly enabled: () => boolean = () => true
  ) {}

  static readonly LAYERS: readonly TestLayer[] = [
    new TestLayer('ui', 'test:fast', true),
    new TestLayer('api', 'test:fast', false),
    new TestLayer('manuals', 'manuals', true, () => process.env.QA_MANUALS === '1'),
  ];

  /** The layer a project belongs to (`ui:user` -> ui), or undefined for `setup`. */
  static ofProject(projectName: string): TestLayer | undefined {
    return TestLayer.LAYERS.find((layer) => layer.name === projectName.split(':')[0]);
  }

  /** The layers this app has tests for, that are enabled for this run. */
  static forApp(app: App): TestLayer[] {
    return TestLayer.LAYERS.filter((layer) => layer.enabled() && fs.existsSync(app.layerDir(layer.name)));
  }

  /** A project running this layer's tests, with a session (or none) for one persona. */
  project(name: string, session: { storageState?: string; dependencies?: string[] }, headless: boolean): Project {
    const browser = this.usesBrowser ? TestLayer.browserUse(headless) : {};
    return {
      name,
      testDir: `tests/${this.name}`,
      dependencies: session.dependencies ?? [],
      use: { ...browser, ...(session.storageState ? { storageState: session.storageState } : {}) },
    };
  }

  /**
   * Headed runs open maximized and let the page fill the window (viewport null drops the
   * preset's fixed 1280x720; its deviceScaleFactor must go with it). Headless keeps the fixed
   * viewport.
   */
  static browserUse(headless: boolean): Project['use'] {
    if (headless) return { ...devices['Desktop Chrome'] };
    const { deviceScaleFactor: _scale, ...preset } = devices['Desktop Chrome'];
    return { ...preset, viewport: null };
  }
}
