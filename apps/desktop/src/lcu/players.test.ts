import { describe, expect, it } from 'vitest';
import type { LcuGame, LcuSummoner } from '@hexcards/data';
import { combinedSource, type PlayerSource } from './players';

const MIN = 60_000;
const summoner = (puuid: string): LcuSummoner => ({ puuid, gameName: 'Me', tagLine: 'NA1', profileIconId: 1, summonerLevel: 10 } as LcuSummoner);
const game = (id: number, at: number, puuid: string, championId = 1, duration = 1800): LcuGame => ({
  gameId: id, gameCreation: at, gameDuration: duration, queueId: 420, mapId: 11, gameMode: 'CLASSIC',
  participants: [{ participantId: 1, teamId: 100, championId, spell1Id: 4, spell2Id: 14, stats: {} as LcuGame['participants'][0]['stats'] }],
  participantIdentities: [{ participantId: 1, player: { puuid } }],
});

function fake(kind: 'opgg' | 'client', puuid: string, pages: LcuGame[][], fail = false): PlayerSource & { asked: number[] } {
  const asked: number[] = [];
  return {
    kind, label: kind, paged: kind === 'client', asked,
    find: async () => (fail ? Promise.reject(new Error('down')) : summoner(puuid)),
    resolve: async () => (fail ? Promise.reject(new Error('down')) : summoner(puuid)),
    ranks: async () => ({ solo: null, flex: null }),
    history: async (_p, begin) => {
      asked.push(begin);
      if (fail) throw new Error('down');
      return pages[begin / 20] ?? [];
    },
    game: async (_p, id) => {
      if (fail) throw new Error('down');
      return [...pages.flat()].find((g) => g.gameId === id)!;
    },
  };
}

describe('combinedSource', () => {
  const web = [game(101, 100 * MIN, 'web'), game(102, 87 * MIN, 'web')];
  const client = [[game(1, 100 * MIN + 30_000, 'cli'), game(2, 95 * MIN, 'cli'), game(3, 80 * MIN, 'cli')]];

  it('shows every game once, the client\'s copy when both have it, under one PUUID', async () => {
    const both = combinedSource(fake('opgg', 'web', [web]), fake('client', 'cli', client));
    const me = await both.resolve({ puuid: 'web', gameName: 'Me', tagLine: 'NA1', profileIconId: 1, region: 'NA' });
    const first = await both.history(me, 0);
    expect(first.map((g) => g.gameId)).toEqual([1, 2, 102, 3]);
    expect(first.every((g) => g.participantIdentities[0]!.player.puuid === 'web')).toBe(true);
    expect(await both.history(me, 20)).toEqual([]);
  });

  it('keeps OP.GG\'s games when the client fails, and the client\'s when OP.GG does', async () => {
    const webOnly = combinedSource(fake('opgg', 'web', [web]), fake('client', 'cli', client, true));
    const a = await webOnly.resolve({ puuid: 'web', gameName: 'Me', tagLine: 'NA1', profileIconId: 1, region: 'NA' });
    expect((await webOnly.history(a, 0)).map((g) => g.gameId)).toEqual([101, 102]);

    const clientOnly = combinedSource(fake('opgg', 'web', [web], true), fake('client', 'cli', client));
    const b = await clientOnly.resolve({ puuid: 'cli', gameName: 'Me', tagLine: 'NA1', profileIconId: 1, region: 'NA' });
    expect((await clientOnly.history(b, 0)).map((g) => g.gameId)).toEqual([1, 2, 3]);
  });

  it('matches a game across sources by champion and length, not by exact start time', async () => {
    // The client stamps lobby creation; OP.GG's start is worked out from its end time, so they can
    // sit a couple of minutes apart. Back-to-back games on the same champion must stay apart.
    const opgg = [game(201, 60 * MIN, 'web', 7, 1500), game(202, 30 * MIN, 'web', 7, 1720), game(203, 0, 'web', 9, 1200)];
    const cli = [[game(11, 60 * MIN - 2 * MIN, 'cli', 7, 1500), game(12, 30 * MIN - 90_000, 'cli', 7, 1721), game(13, 2 * MIN, 'cli', 7, 1200)]];
    const both = combinedSource(fake('opgg', 'web', [opgg]), fake('client', 'cli', cli));
    const me = await both.resolve({ puuid: 'web', gameName: 'Me', tagLine: 'NA1', profileIconId: 1, region: 'NA' });
    expect((await both.history(me, 0)).map((g) => g.gameId)).toEqual([11, 12, 13, 203]);
  });

  it('opens a shared game from OP.GG when the client can\'t load it', async () => {
    const cliSource = fake('client', 'cli', client);
    const both = combinedSource(fake('opgg', 'web', [web]), { ...cliSource, game: async () => Promise.reject(new Error('client gone')) });
    const me = await both.resolve({ puuid: 'web', gameName: 'Me', tagLine: 'NA1', profileIconId: 1, region: 'NA' });
    await both.history(me, 0);
    expect((await both.game(me, 1)).gameId).toBe(101);
    await expect(both.game(me, 2)).rejects.toThrow('client gone');
  });
});
