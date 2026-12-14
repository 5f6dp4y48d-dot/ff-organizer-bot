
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

// ==================================
// CONFIGURAÇÕES
// ==================================

const DONO_ID = "965663131374329856";
const CATEGORIA_TICKET = "ticket";

const db = new Database("ranking.db");

// ==================================
// BANCO DE DADOS
// ==================================

db.exec(`
  CREATE TABLE IF NOT EXISTS jogadores (
    user_id TEXT PRIMARY KEY,
    vitorias INTEGER DEFAULT 0,
    derrotas INTEGER DEFAULT 0
  )
`);

const colunas = db.prepare("PRAGMA table_info(jogadores)").all();

if (!colunas.some(c => c.name === "derrotas")) {
  db.exec("ALTER TABLE jogadores ADD COLUMN derrotas INTEGER DEFAULT 0");
}

// ==================================
// BOT
// ==================================

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// ==================================
// COMANDOS
// ==================================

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
    .setDescription("Publicar o painel de tickets")

];

// ==================================
// BOT ONLINE
// ==================================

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
      {
        body: commands.map(c => c.toJSON())
      }
    );

    console.log("Comandos registrados com sucesso!");

  } catch (error) {

    console.error("Erro ao registrar comandos:", error);

  }

});

// ==================================
// INTERAÇÕES
// ==================================

client.on("interactionCreate", async interaction => {

  // ==================================
  // BOTÃO ABRIR TICKET
  // ==================================

  if (
    interaction.isButton() &&
    interaction.customId === "ticket_open"
  ) {

    const menu = new UserSelectMenuBuilder()
      .setCustomId(`ticket_select_${interaction.user.id}`)
      .setPlaceholder("Escolha quem participará do ticket")
      .setMinValues(1)
      .setMaxValues(10);

    const linha = new ActionRowBuilder()
      .addComponents(menu);

    return interaction.reply({
      content: "🎫 Selecione as pessoas que participarão do seu ticket:",
      components: [linha],
      ephemeral: true
    });

  }

  // ==================================
  // SELECIONAR PARTICIPANTES
  // ==================================

  if (
    interaction.isUserSelectMenu() &&
    interaction.customId.startsWith("ticket_select_")
  ) {

    const criadorId = interaction.customId.replace(
      "ticket_select_",
      ""
    );

    if (interaction.user.id !== criadorId) {

      return interaction.reply({
        content: "❌ Este seletor não pertence a você!",
        ephemeral: true
      });

    }

    if (!interaction.guild) return;

    await interaction.deferReply({ ephemeral: true });

    try {

      // Localizar categoria TICKET
      const categorias = await interaction.guild.channels.fetch();

      const categoria = categorias.find(channel =>
        channel &&
        channel.type === ChannelType.GuildCategory &&
        channel.name.toLowerCase() === CATEGORIA_TICKET
      );

      if (!categoria) {

        return interaction.editReply({
          content: "❌ Não encontrei a categoria TICKET! Crie uma categoria com esse nome no servidor."
        });

      }

      // Participantes do ticket
      const participantes = [
        ...new Set([
          DONO_ID,
          criadorId,
          ...interaction.values
        ])
      ];

      // Permissões privadas
      const permissoes = [

        {
          id: interaction.guild.roles.everyone.id,
          deny: [
            PermissionFlagsBits.ViewChannel
          ]
        },

        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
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

      // Criar ticket dentro da categoria
      const canal = await interaction.guild.channels.create({

        name: `ticket-${nome}-${interaction.id.slice(-4)}`,

        type: ChannelType.GuildText,

        parent: categoria.id,

        topic: `Criador=${criadorId};Participantes=${participantes.join(",")}`,

        permissionOverwrites: permissoes

      });

      // Mensagem do ticket
      const embed = new EmbedBuilder()
        .setColor("#2ECC71")
        .setTitle("🎫 TICKET ABERTO")
        .setDescription(
          `Olá! Ticket aberto por <@${criadorId}>!\n\n` +
          `**Participantes:**\n` +
          participantes.map(id => `<@${id}>`).join("\n") +
          "\n\nUtilize este canal para conversar.\n\n" +
          "🔒 Somente o dono do servidor pode fechar este ticket."
        )
        .setFooter({
          text: "FF ORGANIZER"
        })
        .setTimestamp();

      // Botão de fechar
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

      return interaction.editReply({
        content: `✅ Ticket criado com sucesso dentro da categoria TICKET: ${canal}`
      });

    } catch (error) {

      console.error("Erro ao criar ticket:", error);

      return interaction.editReply({
        content: "❌ Não foi possível criar o ticket. Verifique as permissões do bot."
      });

    }

  }

  // ==================================
  // FECHAR E EXCLUIR TICKET
  // SOMENTE O DONO
  // ==================================

  if (
    interaction.isButton() &&
    interaction.customId === "ticket_close"
  ) {

    // Verificar dono antes de qualquer ação
    if (interaction.user.id !== DONO_ID) {

      return interaction.reply({
        content: "❌ Somente o dono do servidor pode fechar e excluir tickets!",
        ephemeral: true
      });

    }

    const canal = interaction.channel;

    const match = canal?.topic?.match(
      /Criador=(\d+);Participantes=(.*)/
    );

    if (!match) {

      return interaction.reply({
        content: "❌ Este canal não é um ticket válido!",
        ephemeral: true
      });

    }

    await interaction.deferReply({ ephemeral: true });

    try {

      // Excluir canal automaticamente
      await canal.delete(
        `Ticket excluído pelo dono ${interaction.user.tag}`
      );

      return interaction.editReply({
        content: "🔒 Ticket fechado e excluído com sucesso!"
      });

    } catch (error) {

      console.error("Erro ao excluir ticket:", error);

      return interaction.editReply({
        content: "❌ Não foi possível excluir o ticket. Verifique a permissão Gerenciar Canais."
      });

    }

  }

  // ==================================
  // COMANDOS SLASH
  // ==================================

  if (!interaction.isChatInputCommand()) return;

  const comando = interaction.commandName;

  // ==================================
  // VERIFICAR DONO
  // ==================================

  if (
    ["vitoria", "derrota", "ticket"].includes(comando) &&
    interaction.user.id !== DONO_ID
  ) {

    return interaction.reply({
      content: "❌ Somente o dono pode utilizar este comando!",
      ephemeral: true
    });

  }

  // ==================================
  // RANK
  // ==================================

  if (comando === "rank") {

    const jogador =
      interaction.options.getUser("jogador") ||
      interaction.user;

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

        {
          name: "Jogador",
          value: jogador.username,
          inline: false
        },

        {
          name: "🏆 Vitórias",
          value: `${vitorias}`,
          inline: true
        },

        {
          name: "❌ Derrotas",
          value: `${derrotas}`,
          inline: true
        },

        {
          name: "🎮 Partidas",
          value: `${partidas}`,
          inline: true
        },

        {
          name: "📊 Aproveitamento",
          value: `${aproveitamento}%`,
          inline: true
        }

      )
      .setFooter({
        text: "FF ORGANIZER"
      });

    return interaction.reply({
      embeds: [embed]
    });

  }

  // ==================================
  // VITORIA E DERROTA
  // ==================================

  if (
    comando === "vitoria" ||
    comando === "derrota"
  ) {

    const jogador =
      interaction.options.getUser("jogador");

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
      .setFooter({
        text: "Ranking oficial do servidor"
      });

    return interaction.reply({
      embeds: [embed]
    });

  }

  // ==================================
  // PUBLICAR PAINEL DE TICKETS
  // ==================================

  if (comando === "ticket") {

    const embed = new EmbedBuilder()
      .setColor("#3498DB")
      .setTitle("🎫 CENTRAL DE TICKETS")
      .setDescription(
        "Precisa de atendimento?\n\n" +
        "Clique no botão abaixo para abrir seu ticket.\n\n" +
        "🔒 Seu canal será privado.\n" +
        "👥 Você poderá escolher quem participará.\n" +
        "📂 Os tickets serão criados na categoria TICKET.\n" +
        "🛡️ Somente o dono poderá fechar e excluir."
      )
      .setFooter({
        text: "FF ORGANIZER"
      });

    const botao = new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId("ticket_open")
        .setLabel("Abrir Ticket")
        .setEmoji("🎫")
        .setStyle(ButtonStyle.Success)

    );

    return interaction.reply({
      embeds: [embed],
      components: [botao]
    });

  }

});

// ==================================
// LOGIN
// ==================================

client.login(process.env.DISCORD_TOKEN);
