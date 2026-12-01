import test from 'node:test';
import assert from 'node:assert/strict';
import { selectMatchPlayer } from '../src/lib/matchPlayer';
test('a match opened for if selects if, even when another player leads team one',()=>{
 const players=[{steamId:'76561198000000001',kills5:0},{steamId:'76561199834318197',kills5:1}];
 assert.equal(selectMatchPlayer(players,null,'76561199834318197').kills5,1);
 assert.equal(selectMatchPlayer(players,players[0].steamId,players[1].steamId),players[0]);
 assert.equal(selectMatchPlayer(players,null,null),players[0]);
 assert.equal(selectMatchPlayer(players,null,players[1].steamId),players[1]); // auth/profile can arrive after match data
 assert.equal(selectMatchPlayer([],null,players[1].steamId),undefined);
});
