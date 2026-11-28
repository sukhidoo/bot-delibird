// Giveaway Bot — posts a giveaway, exports entrants' server nicknames, picks a winner,
// and sends private DMs to members with /whisper (nothing is posted in the channel).
require('dotenv').config();
const crypto = require('node:crypto');
const {
  Client,
  Events,
  GatewayIntentBits,
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  SlashCommandBuilder,
  PermissionFlagsBits,
  InteractionContextType,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const EMOJI = process.env.GIVEAWAY_EMOJI || '🎁';
// Optional: only allow /whisper in this channel (right-click channel → Copy Channel ID).
const WHISPER_CHANNEL_ID = (process.env.WHISPER_CHANNEL_ID || '').trim();

if (!TOKEN) {
  console.error('Missing DISCORD_TOKEN. Put it in a .env file (see .env.example).');
  process.exit(1);
}

// Only the Guilds intent is needed: reactions and members are fetched on demand.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// ---------- Commands (only people with "Manage Server" can see/use them) ----------
const commands = [
  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Post a giveaway announcement in this channel')
    .addStringOption((o) =>
      o.setName('prize').setDescription('What are you giving away?').setRequired(true))
    .addStringOption((o) =>
      o.setName('ends').setDescription('When it ends, e.g. "Sunday, Nov 29 at 8 PM"').setRequired(true))
    .addIntegerOption((o) =>
      o.setName('winners').setDescription('How many winners (default 1)').setMinValue(1).setMaxValue(50))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),

  new SlashCommandBuilder()
    .setName('whisper')
    .setDescription('Have the bot DM a member privately (nothing is posted in the channel)')
    .addUserOption((o) =>
      o.setName('member').setDescription('Who gets the message (pick them or paste their user ID)').setRequired(true))
    .addStringOption((o) =>
      o.setName('message').setDescription('The private message').setRequired(true).setMaxLength(1800))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),

  new ContextMenuCommandBuilder()
    .setName('Export Giveaway Entries')
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),

  new ContextMenuCommandBuilder()
    .setName('Pick Giveaway Winner')
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),
].map((c) => c.toJSON());

// Register commands per server so they show up right away.
async function registerCommands(guild) {
  try {
    await guild.commands.set(commands);
    console.log(`Commands registered in "${guild.name}"`);
  } catch (err) {
    console.error(`Could not register commands in "${guild.name}":`, err.message);
  }
}

client.once(Events.ClientReady, async (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  for (const guild of c.guilds.cache.values()) await registerCommands(guild);
});
client.on(Events.GuildCreate, registerCommands);

// ---------- Announcement text ----------
function announcementText(prize, ends, winners) {
  const winnerLine = winners > 1 ? `**🏅 Winners:** ${winners}\n` : '';
  return [
    '🎉 **DISCORD-EXCLUSIVE GIVEAWAY** 🎉',
    '',
    'Trainers, this giveaway is **only for members of this Discord server**! 🏆',
    '',
    `**🎁 Prize:** ${prize}`,
    `${winnerLine}**⏰ Ends:** ${ends}`,
    '',
    '**How to enter:**',
    `1️⃣ React to this message with ${EMOJI}`,
    '2️⃣ Make sure your **server nickname matches your Pokémon GO trainer name** *exactly*',
    '',
    "⚠️ **If your server name doesn't match your Pokémon GO name, your entry won't count.** We need to be able to find you in-game to send your prize!",
    '',
    '**How to change your server nickname:**',
    '📱 Mobile: Tap the server name → tap your profile → **Edit Server Profile** → change **Nickname**',
    '💻 Desktop: Right-click your name in the member list → **Edit Server Profile** → change **Nickname**',
    '',
    `Winner(s) will be picked at random from everyone who reacts with ${EMOJI} and announced here. Good luck, trainers! ✨`,
  ].join('\n');
}

// ---------- Collect everyone who reacted ----------
async function getEntries(message) {
  let reaction = message.reactions.cache.find(
    (r) => r.emoji.name === EMOJI || r.emoji.toString() === EMOJI,
  );
  // If the giveaway emoji isn't there but the message has exactly one reaction, use that one.
  if (!reaction && message.reactions.cache.size === 1) reaction = message.reactions.cache.first();
  if (!reaction) return null;

  // Reaction users come back 100 at a time — keep paging until we have them all.
  const users = new Map();
  let after;
  while (true) {
    const batch = await reaction.users.fetch({ limit: 100, after });
    for (const [id, user] of batch) users.set(id, user);
    if (batch.size < 100) break;
    after = batch.lastKey();
  }

  const inServer = [];
  const leftServer = [];
  for (const user of users.values()) {
    if (user.bot) continue;
    try {
      const member = await message.guild.members.fetch(user.id);
      inServer.push({ id: user.id, name: member.displayName, username: user.username });
    } catch {
      leftServer.push({ id: user.id, name: user.globalName ?? user.username, username: user.username });
    }
  }

  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  inServer.sort(byName);
  leftServer.sort(byName);
  return { emoji: reaction.emoji.toString(), inServer, leftServer };
}

async function fetchTargetMessage(interaction) {
  // Re-fetch so the reaction counts are fresh.
  return interaction.channel.messages.fetch({ message: interaction.targetId, force: true });
}

// ---------- Handlers ----------
async function handleGiveaway(interaction) {
  const prize = interaction.options.getString('prize');
  const ends = interaction.options.getString('ends');
  const winners = interaction.options.getInteger('winners') ?? 1;

  const posted = await interaction.channel.send({
    content: announcementText(prize, ends, winners),
    allowedMentions: { parse: [] },
  });
  await posted.react(EMOJI);
  await interaction.reply({
    content: `✅ Giveaway posted! When it's over, right-click the post → **Apps** → **Export Giveaway Entries** or **Pick Giveaway Winner**.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handleExport(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const message = await fetchTargetMessage(interaction);
  const entries = await getEntries(message);

  if (!entries) {
    return interaction.editReply(`I couldn't find a ${EMOJI} reaction on that message.`);
  }
  const { inServer, leftServer, emoji } = entries;
  if (inServer.length === 0) {
    return interaction.editReply(`Nobody in the server has reacted with ${emoji} yet.`);
  }

  const names = inServer.map((e) => e.name).join('\n');
  let fileText = names + '\n';
  if (leftServer.length) {
    fileText += `\n--- Reacted but no longer in the server (not eligible) ---\n`;
    fileText += leftServer.map((e) => `${e.name} (@${e.username})`).join('\n') + '\n';
  }
  const file = new AttachmentBuilder(Buffer.from(fileText, 'utf8'), { name: 'giveaway-entries.txt' });

  let content = `${emoji} **${inServer.length} ${inServer.length === 1 ? 'entry' : 'entries'}** (server nicknames, A–Z)`;
  if (leftServer.length) content += `\n⚠️ ${leftServer.length} reacted but left the server — listed separately in the file.`;
  const block = `\n\`\`\`\n${names}\n\`\`\``;
  content += (content + block).length <= 1900 ? block : '\nThe list is long, so it\'s in the attached file.';

  await interaction.editReply({ content, files: [file] });
}

async function handlePick(interaction) {
  await interaction.deferReply();
  const message = await fetchTargetMessage(interaction);
  const entries = await getEntries(message);

  if (!entries || entries.inServer.length === 0) {
    return interaction.editReply(`There are no eligible ${EMOJI} entries on that message yet.`);
  }
  const pool = entries.inServer;
  const winner = pool[crypto.randomInt(pool.length)];

  await interaction.editReply({
    content:
      `🎉 **Congratulations <@${winner.id}>!** You won the giveaway! 🎁\n` +
      `We'll look you up in Pokémon GO as **${winner.name}** — if that's not your trainer name, let us know right away!\n` +
      `-# Picked at random from ${pool.length} eligible ${pool.length === 1 ? 'entry' : 'entries'}.`,
    allowedMentions: { users: [winner.id] },
  });
}

async function handleWhisper(interaction) {
  if (WHISPER_CHANNEL_ID && interaction.channelId !== WHISPER_CHANNEL_ID) {
    return interaction.reply({
      content: `You can only use /whisper in <#${WHISPER_CHANNEL_ID}>.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const target = interaction.options.getUser('member');
  const text = interaction.options.getString('message');

  if (target.bot) {
    return interaction.reply({ content: "You can't whisper to a bot.", flags: MessageFlags.Ephemeral });
  }
  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  if (!member) {
    return interaction.reply({ content: "That person isn't in this server.", flags: MessageFlags.Ephemeral });
  }

  // Only the person running the command sees these replies; nothing is posted in the channel.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const sender = interaction.member?.displayName ?? interaction.user.username;
  try {
    await target.send({
      content: `📩 **Message from ${sender} (${interaction.guild.name}):**\n>>> ${text}`,
      allowedMentions: { parse: [] },
    });
  } catch (err) {
    // 50007 = Discord won't let the bot DM this person (their DMs are closed to server members).
    const reason = err.code === 50007
      ? `**${member.displayName}** has DMs turned off for this server, so I couldn't message them. ` +
        'They can turn it on in the server menu → **Privacy Settings** → **Direct Messages**.'
      : `I couldn't DM **${member.displayName}**: ${err.message}`;
    return interaction.editReply(`❌ ${reason}`);
  }

  await interaction.editReply(`✅ DM sent to **${member.displayName}**:\n>>> ${text}`);
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'giveaway') {
      await handleGiveaway(interaction);
    } else if (interaction.isChatInputCommand() && interaction.commandName === 'whisper') {
      await handleWhisper(interaction);
    } else if (interaction.isMessageContextMenuCommand()) {
      if (interaction.commandName === 'Export Giveaway Entries') await handleExport(interaction);
      if (interaction.commandName === 'Pick Giveaway Winner') await handlePick(interaction);
    }
  } catch (err) {
    console.error(err);
    const msg = { content: `Something went wrong: ${err.message}`, flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.editReply(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
});

client.login(TOKEN);
