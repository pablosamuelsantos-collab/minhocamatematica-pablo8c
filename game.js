// Elementos da tela (HTML)
const canvas = document.getElementById("telaJogo");
const ctx = canvas.getContext("2d");
const textoNivel = document.getElementById("textoNivel");
const textoPontos = document.getElementById("textoPontos");
const textoConta = document.getElementById("textoConta");
const caixaFeedback = document.getElementById("caixaFeedback");
const telaSobreposicao = document.getElementById("telaSobreposicao");
const tituloSobre = document.getElementById("tituloSobre");
const textoSobre = document.getElementById("textoSobre");
const btnIniciar = document.getElementById("btnIniciar");
const btnTema = document.getElementById("btnTema");
const botoesSeta = document.querySelectorAll(".btn-seta");

// Configurações do quadro (grade 16x16 quadrados de 25px cada = 400x400)
const TOTAL_BLOCOS = 16;
const TAMANHO_BLOCO = canvas.width / TOTAL_BLOCOS;
const TOTAL_NIVEIS = 7;

// Variáveis principais do jogo
let minhoca = [];
let direcaoAtual = { x: 1, y: 0 };
let proximaDirecao = { x: 1, y: 0 };
let opcoesNoQuadro = [];
let contaAtual = { texto: "", resposta: 0, explicacao: "" };

let nivelAtual = 1;
let pontos = 0;
let jogoAtivo = false;
let loopJogo = null;
let tempoInicio = 0;

// --- CONTRATO DE COMUNICAÇÃO COM O PORTAL ---
function enviarMensagemPortal(dados) {
  window.parent.postMessage(dados, "*");
}

function atualizarAlturaPortal() {
  const altura = document.documentElement.scrollHeight;
  enviarMensagemPortal({ type: "vrgame:resize", height: altura });
}

// Avisa o portal que o jogo carregou e observa mudanças de tamanho na tela
window.addEventListener("load", () => {
  enviarMensagemPortal({ type: "vrgame:ready" });
  atualizarAlturaPortal();

  const observadorTamanho = new ResizeObserver(() => {
    atualizarAlturaPortal();
  });
  observadorTamanho.observe(document.body);
});

window.addEventListener("resize", atualizarAlturaPortal);

// Escuta ordens do portal (mudar tema ou tela cheia)
window.addEventListener("message", (evento) => {
  const dados = evento.data;
  if (!dados || typeof dados !== "object") return;

  if (dados.type === "vrgame:theme") {
    const tema = dados.theme === "light" ? "light" : "dark";
    document.body.setAttribute("data-theme", tema);
    desenharQuadro();
  }

  if (dados.type === "vrgame:fullscreen") {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
});

// Botão interno para alternar entre tema escuro (quadro negro) e claro (quadro branco)
btnTema.addEventListener("click", () => {
  const temaAtual = document.body.getAttribute("data-theme");
  const novoTema = temaAtual === "dark" ? "light" : "dark";
  document.body.setAttribute("data-theme", novoTema);
  desenharQuadro();
});

// --- LÓGICA DAS CONTAS DE MATEMÁTICA (PROGRESSÃO POR NÍVEL) ---
function gerarContaPorNivel(nivel) {
  let num1, num2, resposta, texto, explicacao;

  if (nivel <= 2) {
    // Níveis 1 e 2: somas simples com números positivos
    num1 = numeroAleatorio(2, 12);
    num2 = numeroAleatorio(2, 12);
    resposta = num1 + num2;
    texto = `${num1} + ${num2} = ?`;
    explicacao = `${num1} + ${num2} é igual a ${resposta}.`;
  } else if (nivel <= 4) {
    // Níveis 3 e 4: subtrações com resultado positivo
    num1 = numeroAleatorio(10, 25);
    num2 = numeroAleatorio(2, num1);
    resposta = num1 - num2;
    texto = `${num1} - ${num2} = ?`;
    explicacao = `Tirando ${num2} de ${num1}, sobram ${resposta}.`;
  } else if (nivel <= 6) {
    // Níveis 5 e 6: introdução a números negativos (Ensino Fundamental 2)
    num1 = numeroAleatorio(3, 12);
    num2 = numeroAleatorio(num1 + 1, 20);
    resposta = num1 - num2;
    texto = `${num1} - ${num2} = ?`;
    explicacao = `Como ${num2} é maior que ${num1}, o resultado fica negativo: ${resposta}.`;
  } else {
    // Nível 7 (Desafio final): operação com número negativo na frente
    num1 = numeroAleatorio(-10, -2);
    num2 = numeroAleatorio(4, 15);
    resposta = num1 + num2;
    texto = `(${num1}) + ${num2} = ?`;
    explicacao = `Devendo ${Math.abs(num1)} e ganhando ${num2}, o saldo final é ${resposta}.`;
  }

  return { texto, resposta, explicacao };
}

function numeroAleatorio(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Gera uma posição livre no quadro onde não tenha minhoca nem outro número
function gerarPosicaoLivre() {
  let posX, posY, ocupada;
  do {
    posX = numeroAleatorio(1, TOTAL_BLOCOS - 2);
    posY = numeroAleatorio(1, TOTAL_BLOCOS - 2);

    const bateNaMinhoca = minhoca.some((parte) => parte.x === posX && parte.y === posY);
    const bateEmOpcao = opcoesNoQuadro.some((op) => op.x === posX && op.y === posY);
    ocupada = bateNaMinhoca || bateEmOpcao;
  } while (ocupada);

  return { x: posX, y: posY };
}

// Cria a conta da rodada e coloca 1 resposta certa + 2 respostas erradas no quadro
function prepararNovaRodada() {
  contaAtual = gerarContaPorNivel(nivelAtual);
  textoConta.textContent = contaAtual.texto;
  textoNivel.textContent = `${nivelAtual}/${TOTAL_NIVEIS}`;
  opcoesNoQuadro = [];

  // Adiciona a resposta certa
  const posCerta = gerarPosicaoLivre();
  opcoesNoQuadro.push({
    x: posCerta.x,
    y: posCerta.y,
    valor: contaAtual.resposta,
    correta: true
  });

  // Gera 2 distratores (respostas erradas próximas do valor real)
  const valoresUsados = new Set([contaAtual.resposta]);
  while (opcoesNoQuadro.length < 3) {
    const diferenca = numeroAleatorio(-5, 5);
    const valorErrado = contaAtual.resposta + (diferenca === 0 ? 3 : diferenca);

    if (!valoresUsados.has(valorErrado)) {
      valoresUsados.add(valorErrado);
      const posErrada = gerarPosicaoLivre();
      opcoesNoQuadro.push({
        x: posErrada.x,
        y: posErrada.y,
        valor: valorErrado,
        correta: false
      });
    }
  }
}

// --- CONTROLE DE INÍCIO, MOVIMENTO E COLISÕES ---
function iniciarJogo() {
  nivelAtual = 1;
  pontos = 0;
  textoPontos.textContent = pontos;
  tempoInicio = Date.now();

  // Minhoca começa no meio do quadro com tamanho 3
  minhoca = [
    { x: 6, y: 8 },
    { x: 5, y: 8 },
    { x: 4, y: 8 }
  ];
  direcaoAtual = { x: 1, y: 0 };
  proximaDirecao = { x: 1, y: 0 };

  atualizarFeedback("Guie a minhoca até o resultado certo!", "neutro");
  telaSobreposicao.classList.add("oculta");
  jogoAtivo = true;

  prepararNovaRodada();
  iniciarVelocidadeDoNivel();
  desenharQuadro();
}

// A velocidade aumenta aos poucos a cada nível (mas continua jogável)
function iniciarVelocidadeDoNivel() {
  if (loopJogo) clearInterval(loopJogo);
  const intervaloMs = Math.max(150, 260 - nivelAtual * 14);
  loopJogo = setInterval(atualizarJogo, intervaloMs);
}

function atualizarJogo() {
  if (!jogoAtivo) return;

  direcaoAtual = { ...proximaDirecao };
  const cabecaAtual = minhoca[0];
  const novaCabeca = {
    x: cabecaAtual.x + direcaoAtual.x,
    y: cabecaAtual.y + direcaoAtual.y
  };

  // 1. Verifica se bateu na borda do quadro
  if (
    novaCabeca.x < 0 ||
    novaCabeca.x >= TOTAL_BLOCOS ||
    novaCabeca.y < 0 ||
    novaCabeca.y >= TOTAL_BLOCOS
  ) {
    encerrarJogo(false, "Ops! A minhoca bateu na borda do quadro.");
    return;
  }

  // 2. Verifica se bateu no próprio corpo
  const bateuNoCorpo = minhoca.some(
    (parte) => parte.x === novaCabeca.x && parte.y === novaCabeca.y
  );
  if (bateuNoCorpo) {
    encerrarJogo(false, "Ops! A minhoca bateu no próprio corpo.");
    return;
  }

  // Move a cabeça para frente
  minhoca.unshift(novaCabeca);

  // 3. Verifica se comeu algum número no quadro
  const opcaoComida = opcoesNoQuadro.find(
    (op) => op.x === novaCabeca.x && op.y === novaCabeca.y
  );

  if (opcaoComida) {
    if (opcaoComida.correta) {
      // Acertou a conta! Minhoca cresce (não removemos a cauda)
      pontos += 10;
      textoPontos.textContent = pontos;
      atualizarFeedback(`Acertou! ${contaAtual.explicacao}`, "acerto");

      if (nivelAtual >= TOTAL_NIVEIS) {
        encerrarJogo(true, "Parabéns! Você completou todos os 7 níveis!");
        return;
      }

      nivelAtual++;
      prepararNovaRodada();
      iniciarVelocidadeDoNivel();
    } else {
      // Comeu o número errado!
      encerrarJogo(
        false,
        `Você pegou ${opcaoComida.valor}, mas ${contaAtual.explicacao}`
      );
      return;
    }
  } else {
    // Se não comeu nada, remove a ponta da cauda para manter o tamanho
    minhoca.pop();
  }

  desenharQuadro();
}

function encerrarJogo(venceu, motivo) {
  jogoAtivo = false;
  clearInterval(loopJogo);

  const tempoTotalMs = Date.now() - tempoInicio;
  const maximoPontos = TOTAL_NIVEIS * 10;

  if (venceu) {
    atualizarFeedback(motivo, "acerto");
    tituloSobre.textContent = "Você Venceu!";
    textoSobre.textContent = `Você acertou todas as 7 contas e fez ${pontos} pontos!`;
  } else {
    atualizarFeedback(motivo, "erro");
    tituloSobre.textContent = "Fim de Jogo";
    textoSobre.textContent = `${motivo} Você chegou até o nível ${nivelAtual}.`;
  }

  btnIniciar.textContent = "Jogar Novamente";
  telaSobreposicao.classList.remove("oculta");

  // Envia resultado final para o portal
  enviarMensagemPortal({
    type: "vrgame:finish",
    score: pontos,
    maxScore: maximoPontos,
    timeMs: tempoTotalMs,
    detail: { jogo: "minhoca-matematica" }
  });
}

function atualizarFeedback(mensagem, tipo) {
  caixaFeedback.textContent = mensagem;
  caixaFeedback.className = `feedback ${tipo}`;
}

// --- DESENHO DO QUADRO E DA MINHOCA NO CANVAS ---
function desenharQuadro() {
  const temaClaro = document.body.getAttribute("data-theme") === "light";

  // Fundo do quadro
  ctx.fillStyle = temaClaro ? "#ffffff" : "#1e3528";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Linhas suaves da grade (estilo caderno/quadro)
  ctx.strokeStyle = temaClaro ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.06)";
  ctx.lineWidth = 1;
  for (let i = 1; i < TOTAL_BLOCOS; i++) {
    const pos = i * TAMANHO_BLOCO;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(canvas.width, pos);
    ctx.stroke();
  }

  // Desenha os números (opções de resposta) no quadro
  opcoesNoQuadro.forEach((opcao) => {
    const centroX = opcao.x * TAMANHO_BLOCO + TAMANHO_BLOCO / 2;
    const centroY = opcao.y * TAMANHO_BLOCO + TAMANHO_BLOCO / 2;

    // Círculo de destaque para o número
    ctx.fillStyle = temaClaro ? "#fef3c7" : "#2b4c3a";
    ctx.beginPath();
    ctx.arc(centroX, centroY, TAMANHO_BLOCO * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = temaClaro ? "#d97706" : "#ffd166";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Texto do número
    ctx.fillStyle = temaClaro ? "#1d2622" : "#ffd166";
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(opcao.valor), centroX, centroY + 1);
  });

  // Desenha a minhoca
  minhoca.forEach((parte, indice) => {
    const x = parte.x * TAMANHO_BLOCO + 2;
    const y = parte.y * TAMANHO_BLOCO + 2;
    const tamanho = TAMANHO_BLOCO - 4;

    // Cabeça tem cor diferente do corpo
    if (indice === 0) {
      ctx.fillStyle = temaClaro ? "#0d9488" : "#2ec4b6";
    } else {
      ctx.fillStyle = temaClaro ? "#14b8a6" : "#52b788";
    }

    ctx.beginPath();
    ctx.roundRect(x, y, tamanho, tamanho, 6);
    ctx.fill();

    // Olhinhos na cabeça da minhoca
    if (indice === 0) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x + tamanho * 0.32, y + tamanho * 0.35, 2.5, 0, Math.PI * 2);
      ctx.arc(x + tamanho * 0.68, y + tamanho * 0.35, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// --- CONTROLES (TECLADO E BOTÕES NA TELA) ---
function mudarDirecao(novaDir) {
  if (!jogoAtivo) return;

  // Impede a minhoca de dar meia-volta instantânea sobre si mesma
  if (novaDir === "CIMA" && direcaoAtual.y === 0) {
    proximaDirecao = { x: 0, y: -1 };
  } else if (novaDir === "BAIXO" && direcaoAtual.y === 0) {
    proximaDirecao = { x: 0, y: 1 };
  } else if (novaDir === "ESQUERDA" && direcaoAtual.x === 0) {
    proximaDirecao = { x: -1, y: 0 };
  } else if (novaDir === "DIREITA" && direcaoAtual.x === 0) {
    proximaDirecao = { x: 1, y: 0 };
  }
}

document.addEventListener("keydown", (evento) => {
  const tecla = evento.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(tecla)) {
    evento.preventDefault();
  }

  if (tecla === "ArrowUp" || tecla === "w" || tecla === "W") mudarDirecao("CIMA");
  if (tecla === "ArrowDown" || tecla === "s" || tecla === "S") mudarDirecao("BAIXO");
  if (tecla === "ArrowLeft" || tecla === "a" || tecla === "A") mudarDirecao("ESQUERDA");
  if (tecla === "ArrowRight" || tecla === "d" || tecla === "D") mudarDirecao("DIREITA");
});

botoesSeta.forEach((botao) => {
  botao.addEventListener("click", () => {
    const dir = botao.getAttribute("data-dir");
    mudarDirecao(dir);
  });
});

btnIniciar.addEventListener("click", iniciarJogo);

// Desenha o quadro inicial parado ao abrir a página
desenharQuadro();