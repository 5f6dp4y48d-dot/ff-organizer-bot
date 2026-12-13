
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

const db = new Database("ranking.db");

// Criar tabela sem perder dados existentes
db.exec(`
  CREATE TABLE IF NOT EXISTS jogadores (
    user_id TEXT PRIMARY KEY,
    vitorias INTEGER DEFAULT 0,
    derrotas INTEGER DEFAULT 0
  )
`);

// Atualizar banco antigo, se necessário
const colunas = db.prepare("PRAGMA table_info(jogadores)").all();

if (!colunas.some(c => c.name === "derrotas")) {
  db.exec("ALTER TABLE jogadores ADD COLUMN derrotas INTEGER DEFAULT 0");
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Comandos
const commands = [
  new SlashCommandBuilder()
    .setName("rank")
    .setDescription("Consultar estatísticas do jogador")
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
    .setName("derrota")
    .setDescription("Registrar uma derrota")
    .addUserOption(option =>
      option.setName("jogador")
        .setDescription("Jogador derrotado")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("top")
    .setDescription("Ver o TOP 10 jogadores")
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
      { body: commands.map(c => c.toJSON()) }
    );

    console.log("Comandos registrados com sucesso!");
  } catch (error) {
    console.error("Erro ao registrar comandos:", error);
  }
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const comando = interaction.commandName;

  // RANK
  if (comando === "rank") {
    const jogador =
      interaction.options.getUser("jogador") || interaction.user;

    const dados = db.prepare(`
      SELECT vitorias, derrotas
      FROM jogadores
      WHERE user_id = ?
    `).get(jogador.id);

    const vitorias = dados?.vitorias || 0;
    const derrotas = dados?.derrotas || 0;
    const partidas = vitorias + derrotas;

    const aproveitamento = partidas > 0
      ? ((vitorias / partidas) * 100).toFixed(1)
      : "0.0";

    const embed = new EmbedBuilder()
      .setColor("#FFD700")
      .setTitle("🏆 RANK DO JOGADOR")
      .setThumbnail(jogador.displayAvatarURL())
      .addFields(
        { name: "Jogador", value: jogador.username, inline: false },
        { name: "🏆 Vitórias", value: `${vitorias}`, inline: true },
        { name: "❌ Derrotas", value: `${derrotas}`, inline: true },
        { name: "🎮 Partidas", value: `${partidas}`, inline: true },
        { name: "📊 Aproveitamento", value: `${aproveitamento}%`, inline: true }
      )
      .setFooter({ text: "FF ORGANIZER" });

    return interaction.reply({ embeds: [embed] });
  }

  // VERIFICAR PERMISSÃO
  if (comando === "vitoria" || comando === "derrota") {
    if (!interaction.memberPermissions?.has(
      PermissionFlagsBits.Administrator
    )) {
      return interaction.reply({
        content: "❌ Você não tem permissão para registrar resultados.",
        ephemeral: true
      });
    }

    const jogador = interaction.options.getUser("jogador");

    const coluna = comando === "vitoria"
      ? "vitorias"
      : "derrotas";

    db.prepare(`
      INSERT INTO jogadores (user_id, ${coluna})
      VALUES (?, 1)
      ON CONFLICT(user_id)
      DO UPDATE SET ${coluna} = ${coluna} + 1
    `).run(jogador.id);

    const resultado = comando === "vitoria"
      ? "🏆 Vitória"
      : "❌ Derrota";

    return interaction.reply({
      content: `${resultado} registrada para ${jogador} com sucesso!`
    });
  }

  // TOP 10
  if (comando === "top") {
    const jogadores = db.prepare(`
      SELECT user_id, vitorias, derrotas
      FROM jogadores
      ORDER BY vitorias DESC, derrotas ASC, user_id ASC
      LIMIT 10
    `).all();

    if (jogadores.length === 0) {
      return interaction.reply("Ainda não existem resultados registrados!");
    }

    const linhas = jogadores.map((j, index) => {
      const partidas = j.vitorias + j.derrotas;

      return `**${index + 1}º** <@${j.user_id}>
🏆 ${j.vitorias} vitórias | ❌ ${j.derrotas} derrotas | 🎮 ${partidas} partidas`;
    });

    const embed = new EmbedBuilder()
      .setColor("#FFD700")
      .setTitle("🥇 TOP 10 - FF ORGANIZER")
      .setDescription(linhas.join("\n\n"))
      .setFooter({ text: "Ranking oficial do servidor" });

    return interaction.reply({ embeds: [embed] });
  }
});

client.login(process.env.DISCORD_TOKEN);
