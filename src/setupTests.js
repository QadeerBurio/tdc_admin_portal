// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Test time limits for a full run (fix/flaky-under-load). Measured on this repo's suite (4 physical cores, 8 logical):
//   - Jest started 7 workers (logical cores - 1); heavy jsdom pages then ran past their limits. "npm test" now uses
//     --maxWorkers=50% (one per physical core): 73/73 suites, 109 s, against 98 s with 1-6 suites failing.
//   - the slowest test (AdminUniversitiesPages, a 50-row pager rendered 4 times) takes 4.2 s alone and up to 15.9 s
//     in a full run: Jest's 5 s default is below what it needs, so 30 s per test.
//   - a 50-row page re-render takes 1-3 s in a full run, over findBy / waitFor's 1 s default: 5 s.
import { configure } from '@testing-library/react';
jest.setTimeout(30000);
configure({ asyncUtilTimeout: 5000 });
