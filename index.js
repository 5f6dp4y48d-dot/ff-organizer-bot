
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder
} = require("discord.js");

const Database = require("better-sqlite3");

// Banco de dados
const db = new Database("ranking.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS jogadores (
    user_id TEXT PRIMARY KEY,
    vitorias INTEGER DEFAULT 0
  )
`);

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Comandos
const commands = [
  new SlashCommandBuilder()
    .setName("rank")
    .setDescription("Consultar ranking de vitórias")
    .addUserOption(option =>
      option.setName("jogador")
        .setDescription("Jogador que deseja consultar")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("vitoria")
    .setDescription("Registrar uma vitória")
    .addUserOption(option =>
      option.setName("jogador")
        .setDescription("Jogador vencedor")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("top")
    .setDescription("Ver os melhores jogadores")
];

client.once("ready", async () => {
  console.log(`Bot conectado como ${client.user.tag}`);

  const rest = new REST({ version: "10" })
    .setToken(process.env.DISCORD_TOKEN);

  try {
    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands.map(command => command.toJSON()) }
    );

    console.log("Comandos registrados com sucesso!");
  } catch (error) {
    console.error("Erro ao registrar comandos:", error);
  }
});

// Respostas aos comandos
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const command = interaction.commandName;

  // RANK
  if (command === "rank") {
    const jogador =
      interaction.options.getUser("jogador") || interaction.user;

    const dados = db.prepare(
      "SELECT vitorias FROM jogadores WHERE user_id = ?"
    ).get(jogador.id);

    const vitorias = dados?.vitorias || 0;

    const embed = new EmbedBuilder()
      .setColor("#FFD700")
      .setTitle("🏆 RANK DE JOGADOR")
      .setThumbnail(jogador.displayAvatarURL())
      .addFields(
        { name: "Jogador", value: jogador.username, inline: true },
        { name: "Vitórias", value: `${vitorias}`, inline: true }
      )
      .setFooter({ text: "FF ORGANIZER" });

    await interaction.reply({ embeds: [embed] });
  }

  // VITORIA
  if (command === "vitoria") {
    if (!interaction.memberPermissions?.has(
      PermissionFlagsBits.Administrator
    )) {
      return interaction.reply({
        content: "❌ Você não tem permissão para registrar vitórias.",
        ephemeral: true
      });
    }

    const jogador = interaction.options.getUser("jogador");

    db.prepare(`
      INSERT INTO jogadores (user_id, vitorias)
      VALUES (?, 1)
      ON CONFLICT(user_id)
      DO UPDATE SET vitorias = vitorias + 1
    `).run(jogador.id);

    await interaction.reply({
      content: `🏆 Vitória registrada para ${jogador} com sucesso!`
    });
  }

  // TOP
  if (command === "top") {
    const jogadores = db.prepare(`
      SELECT user_id, vitorias
      FROM jogadores
      ORDER BY vitorias DESC, user_id ASC
      LIMIT 10
    `).all();

    if (jogadores.length === 0) {
      return interaction.reply("Ainda não existem vitórias registradas!");
    }

    const linhas = jogadores.map((jogador, index) =>
      `**${index + 1}º** <@${jogador.user_id}> — 🏆 ${jogador.vitorias} vitórias`
    );

    const embed = new EmbedBuilder()
      .setColor("#FFD700")
      .setTitle("🥇 TOP 10 JOGADORES")
      .setDescription(linhas.join("\n"))
      .setFooter({ text: "FF ORGANIZER" });

    await interaction.reply({ embeds: [embed] });
  }
});

// Conectar o bot
client.login(process.env.DISCORD_TOKEN);
