
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ChannelType,
  ActionRowBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const Database = require("better-sqlite3");

const db = new Database("ranking.db");

// ID do único usuário autorizado
const DONO_ID = "965663131374329856";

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

// COMANDOS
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
    .setDescription("Ver o TOP 10 jogadores"),

  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Abrir um ticket privado")
];

// BOT ONLINE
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

// INTERAÇÕES
client.on("interactionCreate", async interaction => {

  // ==================================
  // SELEÇÃO DE PARTICIPANTES DO TICKET
  // ==================================

  if (
    interaction.isUserSelectMenu() &&
    interaction.customId === "ticket_select"
  ) {

    if (interaction.user.id !== DONO_ID) {
      return interaction.reply({
        content: "❌ Você não tem permissão!",
        ephemeral: true
      });
    }

    if (!interaction.guild) return;

    await interaction.deferUpdate();

    try {
      const participantes = [
        ...new Set([DONO_ID, ...interaction.values])
      ];

      const permissoes = [
        {
          id: interaction.guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels
          ]
        }
      ];

      for (const id of participantes) {
        permissoes.push({
          id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        });
      }

      const nome = interaction.user.username
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "")
        .slice(0, 15) || "membro";

      const canal = await interaction.guild.channels.create({
        name: `ticket-${nome}-${interaction.id.slice(-4)}`,
        type: ChannelType.GuildText,
        topic: `Ticket privado. Dono: ${DONO_ID}. Participantes: ${participantes.join(",")}`,
        permissionOverwrites: permissoes
      });

      const embed = new EmbedBuilder()
        .setColor("#2ECC71")
        .setTitle("🎫 TICKET ABERTO")
        .setDescription(
          `Olá! Este ticket foi aberto pelo dono do servidor.\n\n` +
          `**Participantes:**\n${participantes.map(id => `<@${id}>`).join("\n")}\n\n` +
          "Utilize este canal para conversar."
        )
        .setFooter({ text: "FF ORGANIZER" })
        .setTimestamp();

      const botao = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("ticket_close")
          .setLabel("Fechar Ticket")
          .setEmoji("🔒")
          .setStyle(ButtonStyle.Danger)
      );

      await canal.send({
        embeds: [embed],
        components: [botao]
      });

      await interaction.followUp({
        content: `✅ Ticket criado com sucesso: ${canal}`,
        ephemeral: true
      });

    } catch (error) {
      console.error("Erro ao criar ticket:", error);

      await interaction.followUp({
        content: "❌ Não foi possível criar o ticket. Verifique as permissões do bot.",
        ephemeral: true
      });
    }

    return;
  }

  // ==================================
  // FECHAR TICKET
  // ==================================

  if (
    interaction.isButton() &&
    interaction.customId === "ticket_close"
  ) {

    if (interaction.user.id !== DONO_ID) {
      return interaction.reply({
        content: "❌ Somente o dono pode fechar este ticket!",
        ephemeral: true
      });
    }

    const canal = interaction.channel;

    if (!canal || !canal.topic?.includes(`Dono: ${DONO_ID}`)) {
      return interaction.reply({
        content: "❌ Este canal não foi identificado como um ticket válido.",
        ephemeral: true
      });
    }

    try {
      const resultado = canal.topic.match(/Participantes: (.*)/);
      const participantes = resultado
        ? resultado[1].split(",").filter(Boolean)
        : [];

      for (const id of participantes) {
        if (id !== DONO_ID) {
          await canal.permissionOverwrites.edit(id, {
            SendMessages: false
          });
        }
      }

      await interaction.update({
        content: "🔒 Ticket fechado pelo dono do servidor.",
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId("ticket_closed")
              .setLabel("Ticket Fechado")
              .setEmoji("🔒")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(true)
          )
        ]
      });

    } catch (error) {
      console.error("Erro ao fechar ticket:", error);

      return interaction.reply({
        content: "❌ Não foi possível fechar o ticket.",
        ephemeral: true
      });
    }

    return;
  }

  // ==================================
  // COMANDOS SLASH
  // ==================================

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

  // PERMISSÃO DOS COMANDOS ADMINISTRATIVOS
  if (
    comando === "vitoria" ||
    comando === "derrota" ||
    comando === "ticket"
  ) {

    if (interaction.user.id !== DONO_ID) {
      return interaction.reply({
        content: "❌ Somente o dono pode utilizar este comando!",
        ephemeral: true
      });
    }
  }

  // VITORIA E DERROTA
  if (comando === "vitoria" || comando === "derrota") {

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

  // ==================================
  // ABRIR TICKET
  // ==================================

  if (comando === "ticket") {

    const menu = new UserSelectMenuBuilder()
      .setCustomId("ticket_select")
      .setPlaceholder("Selecione quem participará do ticket")
      .setMinValues(1)
      .setMaxValues(10);

    const linha = new ActionRowBuilder()
      .addComponents(menu);

    const embed = new EmbedBuilder()
      .setColor("#3498DB")
      .setTitle("🎫 SISTEMA DE TICKETS")
      .setDescription(
        "Selecione as pessoas que poderão participar deste ticket.\n\n" +
        "🔒 O canal será privado.\n" +
        "👑 Você será incluído automaticamente."
      )
      .setFooter({ text: "FF ORGANIZER" });

    return interaction.reply({
      embeds: [embed],
      components: [linha],
      ephemeral: true
    });
  }

  // ==================================
  // TOP 10
  // ==================================

  if (comando === "top") {

    const jogadores = db.prepare(`
      SELECT user_id, vitorias, derrotas
      FROM jogadores
      ORDER BY vitorias DESC, derrotas ASC, user_id ASC
      LIMIT 10
    `).all();

    if (jogadores.length === 0) {
      return interaction.reply({
        content: "Ainda não existem resultados registrados!"
      });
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
