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
        x: posErrada