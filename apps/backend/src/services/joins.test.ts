import { describe, expect, it } from 'vitest';
import { JOIN_TTL_MS, JoinStore } from './joins.js';

describe('JoinStore', () => {
  it('returns a join once', () => {
    const store = new JoinStore();
    store.add('server1', 'user1', '1.2.3.4');
    expect(store.take('server1')).toMatchObject({ userId: 'user1', ip: '1.2.3.4' });
    expect(store.take('server1')).toBeNull();
  });

  it('expires old joins', () => {
    let now = 0;
    const store = new JoinStore(() => now);
    store.add('server1', 'user1', '1.2.3.4');
    now = JOIN_TTL_MS + 1;
    expect(store.take('server1')).toBeNull();
  });
});
