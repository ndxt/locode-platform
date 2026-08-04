import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import { expect } from 'vitest';

expect.extend(jestDomMatchers);

// Import i18n to register the translation namespace
import '../i18n';
