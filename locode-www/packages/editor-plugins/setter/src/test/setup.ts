import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import { expect } from 'vitest';

expect.extend(jestDomMatchers);

// jsdom has no selection geometry; the page workspace expression fields use the real editor.
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
Range.prototype.getClientRects ??= () => Object.assign([], { item: () => null });

// Import i18n to register the translation namespace
import '../i18n';
