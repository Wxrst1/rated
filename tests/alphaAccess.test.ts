import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAlphaAuthorized,
  isAllowlistedSteamId,
  isInviteGateEnabled,
  isValidInviteCode,
} from '../server/lib/alphaAccess';

test('invite gate is disabled when ALPHA_INVITE_CODES is empty', () => {
  const env = {};
  assert.equal(isInviteGateEnabled(env), false);
  assert.equal(isAlphaAuthorized({ steamId: '76561198000000001', env }), true);
});

test('invite codes match case-insensitively and reject invalid codes', () => {
  const env = { ALPHA_INVITE_CODES: 'RATED-SQUAD, alpha-friends-01 ' };
  assert.equal(isInviteGateEnabled(env), true);
  assert.equal(isValidInviteCode('rated-squad', env), true);
  assert.equal(isValidInviteCode('  ALPHA-FRIENDS-01 ', env), true);
  assert.equal(isValidInviteCode('WRONG-CODE', env), false);
  assert.equal(isValidInviteCode('', env), false);
});

test('allowlisted SteamIDs and returning registered users bypass invite code requirement', () => {
  const env = {
    ALPHA_INVITE_CODES: 'RATED-SQUAD',
    ALPHA_ALLOW_STEAM_IDS: '76561198123456789, 76561198987654321',
  };

  assert.equal(isAllowlistedSteamId('76561198123456789', env), true);
  assert.equal(
    isAlphaAuthorized({ steamId: '76561198123456789', inviteCode: null, isAlreadyRegistered: false, env }),
    true,
  );
  assert.equal(
    isAlphaAuthorized({ steamId: '76561198000000099', inviteCode: null, isAlreadyRegistered: true, env }),
    true,
  );
  assert.equal(
    isAlphaAuthorized({ steamId: '76561198000000099', inviteCode: 'rated-squad', isAlreadyRegistered: false, env }),
    true,
  );
  assert.equal(
    isAlphaAuthorized({ steamId: '76561198000000099', inviteCode: 'bad-code', isAlreadyRegistered: false, env }),
    false,
  );
});
