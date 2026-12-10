import { Client } from 'pg';
import { runMigrations } from './run-migrations';

jest.mock('pg', () => ({
  Client: jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockResolvedValue(undefined),
    end: jest.fn().mockResolvedValue(undefined),
    query: jest.fn().mockResolvedValue({ rows: [] }),
  })),
}));

const mockClientConstructor = Client as unknown as jest.Mock;

function lastClient(): { query: jest.Mock; end: jest.Mock } {
  const results = mockClientConstructor.mock.results;
  return results[results.length - 1].value as { query: jest.Mock; end: jest.Mock };
}

function callsOf(client: { query: jest.Mock }): string[] {
  return client.query.mock.calls.map(([sql]) => String(sql));
}

describe('runMigrations', () => {
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    mockClientConstructor.mockClear();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it('holds an advisory lock while migrating and releases it afterwards', async () => {
    await runMigrations('postgresql://user:pass@localhost:5432/seamaps_test');

    const client = lastClient();
    const sql = callsOf(client);
    const lockIndex = sql.findIndex((text) => text.includes('pg_advisory_lock'));
    const unlockIndex = sql.findIndex((text) => text.includes('pg_advisory_unlock'));

    expect(lockIndex).toBeGreaterThanOrEqual(0);
    expect(unlockIndex).toBeGreaterThan(lockIndex);
    expect(client.end).toHaveBeenCalledTimes(1);
  });

  it('releases the lock and closes the connection when a migration fails', async () => {
    mockClientConstructor.mockImplementationOnce(() => ({
      connect: jest.fn().mockResolvedValue(undefined),
      end: jest.fn().mockResolvedValue(undefined),
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockRejectedValueOnce(new Error('boom')),
    }));

    await expect(
      runMigrations('postgresql://user:pass@localhost:5432/seamaps_test'),
    ).rejects.toThrow('boom');

    const client = lastClient();
    expect(callsOf(client).some((text) => text.includes('pg_advisory_unlock'))).toBe(true);
    expect(client.end).toHaveBeenCalledTimes(1);
  });
});
