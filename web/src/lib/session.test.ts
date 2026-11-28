// Where a login lands (landingOf), as app/lib/router.dart sends people: a student who opened a join link sees it first.
import { describe, expect, it } from 'vitest';
import { landingOf } from './session';

describe('landingOf', () => {
  it('sends a student who opened a join link to Join a tuition, even with a page to go back to', () => {
    expect(landingOf('student', 'KR7Q4MPAXZ')).toBe('/s/join');
    expect(landingOf('student', 'KR7Q4MPAXZ', '/s/results')).toBe('/s/join');
  });

  it('sends anyone else back to the page they asked for when it is their own, or Home', () => {
    expect(landingOf('student', null)).toBe('/s');
    expect(landingOf('student', null, '/s/results')).toBe('/s/results');
    expect(landingOf('student', null, '/t/classes')).toBe('/s');
    expect(landingOf('teacher', null, '/t/classes')).toBe('/t/classes');
    expect(landingOf('teacher', null, '/s')).toBe('/t');
  });

  it('never sends a tutor to a join link', () => {
    expect(landingOf('teacher', 'KR7Q4MPAXZ')).toBe('/t');
    expect(landingOf('teacher', 'KR7Q4MPAXZ', '/t/classes')).toBe('/t/classes');
  });
});
