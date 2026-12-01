import 'dotenv/config';

const appId = process.env.DISCORD_APPLICATION_ID?.trim();
const botToken = process.env.DISCORD_BOT_TOKEN?.trim();

if (!appId || !botToken) {
  console.error('Missing DISCORD_APPLICATION_ID or DISCORD_BOT_TOKEN in .env');
  process.exit(1);
}

const commands = [
  {
    name: 'rated',
    description: 'Rated CS2 demo-verified analytics commands',
    options: [
      {
        type: 1, // SUB_COMMAND
        name: 'lookup',
        description: 'Look up a CS2 player profile, Premier/FACEIT rating, and Steam standing',
        options: [
          {
            type: 3, // STRING
            name: 'player',
            description: 'Steam profile URL, SteamID64, custom ID, or Rated player name',
            required: true,
          },
        ],
      },
      {
        type: 1, // SUB_COMMAND
        name: 'veto',
        description: 'Generate an instant Premier Season 5 map veto plan for a 5v5 lobby',
        options: [
          {
            type: 3, // STRING
            name: 'lobby',
            description: 'FACEIT match room URL or Steam profile links / SteamID64s',
            required: true,
          },
        ],
      },
    ],
  },
];

async function main() {
  const url = `https://discord.com/api/v10/applications/${encodeURIComponent(appId!)}/commands`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`Failed to register Discord commands (HTTP ${res.status}):`, text);
    process.exit(1);
  }
  console.log('✅ Registered /rated slash commands (lookup, veto) with Discord!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
