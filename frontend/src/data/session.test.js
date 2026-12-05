import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { session } from './session';

afterEach(() => session.reset());

describe('session.check', () => {
  const late401 = () => session.check(new ApiError(401, 'unauthorized'));

  it('marks the session expired on a 401', () => {
    late401();
    expect(session.get()).toEqual({ status: 'out', expired: true });
  });

  it('leaves a deliberate sign-out alone when an older request answers 401', () => {
    session.end();
    late401();
    expect(session.get()).toEqual({ status: 'out' });
  });
});
